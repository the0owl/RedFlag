/**
 * Verify every ToS URL in `site_registry` and null out the ones that are
 * genuinely dead.
 *
 *   npx tsx scripts/verify-registry.ts                    # dry run, whole table
 *   npx tsx scripts/verify-registry.ts --limit 200        # sample first
 *   npx tsx scripts/verify-registry.ts --domain adobe.com
 *   npx tsx scripts/verify-registry.ts --from tmp/x.csv --apply   # write a review
 *
 * A sweep and a write are separate steps on purpose. Re-fetching cannot reproduce
 * an earlier sweep — two runs of this script over the same table disagreed on 95
 * rows purely from local network luck — so `--apply` on its own would write a set
 * nobody reviewed. Sweep first, read the CSV, then replay that exact file with
 * `--from ... --apply`.
 *
 * Why: 57% of the 2,865 rows point at `<own-domain>/terms` — a formulaic guess
 * rather than an observed URL. A 300-row sample found ~16% reachable and
 * legal-looking, and 5% answering HTTP >= 400. Discovery now degrades past a
 * wrong row (see DiscoveryResult.continue), so one costs a wasted reader call
 * instead of the whole scan — but it still costs that, on every scan of the
 * domain, for every user.
 *
 * Nulling `tos_url` rather than deleting the row keeps the site registered under
 * its name; discovery falls through to the live ladder, and the first successful
 * scan writes the real URL back via recordDiscoveredTosUrl.
 *
 * Costs zero Jina credits: pages are fetched with the app's own SSRF-guarded
 * fetch, reduced to text with cheerio, and judged by the same
 * `looksLikeLegalText` the engine uses on every scan.
 *
 * Being unreachable is NOT evidence of being wrong — the lesson tos_build/qc.py
 * already learned. Bot walls, DNS failures, timeouts and TLS errors are reported
 * and kept. So is anything judged only by its text: this reader is weaker than
 * production's, so a page it can't make sense of is reported `thin` and kept.
 * Only HTTP-level evidence nulls a row:
 *   - HTTP 400 / 404 / 410
 *   - a 2xx that redirected to the site root: the document is gone
 *   - a URL that cannot be normalized at all, so no scan could ever fetch it
 *
 * Run it at `--concurrency 4` or lower. At 12 a third of the table times out
 * locally and reads as unreachable, which hides real 404s: the same sweep found
 * 97 dead rows at 12-wide and 172 at 4-wide.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import * as cheerio from "cheerio";
import { normalizeUrl, USER_AGENT } from "@/lib/analysis/discovery";
import { looksLikeLegalText } from "@/lib/analysis/validate";
import { safeFetch } from "@/lib/analysis/net-guard";

// Load .env.local first (secrets), then .env as a fallback (no override).
config({ path: ".env.local" });
config();

const FETCH_TIMEOUT_MS = 12000;
/** Rows verified at once. Bounded so this reads as maintenance, not a scan. */
const DEFAULT_CONCURRENCY = 12;
/** PostgREST's per-request row cap. */
const READ_PAGE = 1000;
/** Rows per UPDATE ... IN (...) when applying. */
const WRITE_CHUNK = 200;
/**
 * Refuse to null more than this share of the rows examined. A misconfigured
 * proxy answering 404 for everything would otherwise empty the table in one run.
 */
const MAX_NULL_RATIO = 0.5;

const DEAD_STATUSES = new Set([400, 404, 410]);
/** The site answered, but with a guard instead of the page. Keep the row. */
const WALL_STATUSES = new Set([401, 403, 407, 429, 451, 503]);

function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

// ---- arguments ------------------------------------------------------------

interface Args {
  /** False (the default) means verify and report, touching nothing. */
  apply: boolean;
  limit: number | null;
  /** Verify only these registrable domains (comma-separated). */
  domains: string[] | null;
  concurrency: number;
  out: string;
  /** Allow a run to null more than MAX_NULL_RATIO of the rows examined. */
  force: boolean;
  /**
   * Null exactly what a previous dry run's CSV condemned, instead of sweeping
   * again. Re-fetching cannot reproduce a review: 95 rows differed between two
   * sweeps of the same table purely from local network luck. Replaying the
   * reviewed file is the only way the write matches the diff that was approved.
   */
  from: string | null;
}

function parseArgs(argv: string[]): Args {
  const value = (flag: string): string | null => {
    const i = argv.indexOf(flag);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const limit = value("--limit");
  const concurrency = value("--concurrency");
  const domains = value("--domain");

  return {
    apply: argv.includes("--apply"),
    limit: limit ? Number(limit) : null,
    domains: domains
      ? domains
          .split(",")
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean)
      : null,
    concurrency: concurrency ? Number(concurrency) : DEFAULT_CONCURRENCY,
    out: value("--out") ?? `tmp/registry-verify-${stamp}.csv`,
    force: argv.includes("--force"),
    from: value("--from"),
  };
}

// ---- verification ---------------------------------------------------------

interface Row {
  id: string;
  domain: string;
  name: string | null;
  site_url: string | null;
  tos_url: string | null;
}

/**
 * `dead` is the only verdict that writes. The rest are the reasons a row can
 * look bad without being wrong, and each one keeps the row:
 *   ok          — fetched, and the text reads as a legal document
 *   thin        — fetched, but the static text is too short or too sparse to
 *                 judge; Jina renders JS and PDFs, this script doesn't
 *   blocked     — a bot wall or auth gate answered instead of the page
 *   unreachable — DNS, TLS, timeout, or the SSRF guard refused the host
 *   error       — 5xx and other statuses that say nothing about the URL
 */
type Verdict = "ok" | "dead" | "thin" | "blocked" | "unreachable" | "error";

interface Check {
  verdict: Verdict;
  /** Short machine-readable cause, e.g. `http_404`, `error_page`, `timeout`. */
  reason: string;
  status: number | null;
  /** Where the fetch actually landed, after redirects. */
  finalUrl: string;
  signals: number;
  errors: number;
  chars: number;
}

/** Visible text only: scripts, styles and markup carry no legal signal. */
function textFromHtml(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, template, svg").remove();
  return ($("body").text() || $.root().text()).replace(/\s+/g, " ").trim();
}

/** True when a redirect landed on the site's front door — the document is gone. */
function landedOnRoot(from: string, to: string): boolean {
  try {
    const a = new URL(from);
    const b = new URL(to);
    const bare = b.pathname === "/" || b.pathname === "";
    return bare && a.pathname !== b.pathname;
  } catch {
    return false;
  }
}

async function checkUrl(rawUrl: string): Promise<Check> {
  const blank: Omit<Check, "verdict" | "reason"> = {
    status: null,
    finalUrl: "",
    signals: 0,
    errors: 0,
    chars: 0,
  };

  const url = normalizeUrl(rawUrl);
  if (!url) {
    // No scan could ever fetch this, so keeping it helps nobody.
    return { ...blank, verdict: "dead", reason: "unparseable" };
  }

  let res: Response;
  try {
    res = await safeFetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html,*/*" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const reason = /timeout|abort/i.test(message)
      ? "timeout"
      : /dns/i.test(message)
        ? "dns"
        : message.slice(0, 60).replace(/\s+/g, " ");
    return { ...blank, verdict: "unreachable", reason, finalUrl: url };
  }

  const finalUrl = res.url || url;
  const base = { ...blank, status: res.status, finalUrl };

  if (!res.ok) {
    res.body?.cancel().catch(() => {});
    const reason = `http_${res.status}`;
    if (DEAD_STATUSES.has(res.status)) {
      return { ...base, verdict: "dead", reason };
    }
    if (WALL_STATUSES.has(res.status)) {
      return { ...base, verdict: "blocked", reason };
    }
    return { ...base, verdict: "error", reason };
  }

  if (landedOnRoot(url, finalUrl)) {
    res.body?.cancel().catch(() => {});
    return { ...base, verdict: "dead", reason: "redirect_to_root" };
  }

  const type = res.headers.get("content-type") ?? "";
  if (!/html|text|xml/i.test(type)) {
    // A PDF or DOCX policy is perfectly valid; Jina can read it and this can't.
    res.body?.cancel().catch(() => {});
    return { ...base, verdict: "thin", reason: `unreadable_type:${type.split(";")[0] || "unknown"}` };
  }

  let body: string;
  try {
    body = textFromHtml(await res.text());
  } catch (err) {
    return {
      ...base,
      verdict: "unreachable",
      reason: err instanceof Error ? err.message.slice(0, 60) : "read_failed",
    };
  }

  const verdict = looksLikeLegalText(body);
  const measured = {
    ...base,
    signals: verdict.signals,
    errors: verdict.errors,
    chars: body.length,
  };
  if (verdict.ok) return { ...measured, verdict: "ok", reason: "legal_text" };
  // Everything below reads the *body*, and this script reads it worse than
  // production does: cheerio over static HTML against Jina's rendered markdown.
  // The first sweep proved how badly that misleads — of 22 rows condemned as
  // error pages, 15 were the real policy (see src/lib/analysis/validate.test.ts)
  // and the rest were JS-rendered pages Jina reads fine. So content never nulls
  // a row; only HTTP-level evidence does. `thin` is the honest verdict for
  // "responds, but this reader couldn't get a document out of it".
  return { ...measured, verdict: "thin", reason: verdict.reason ?? "not_legal" };
}

// ---- driving --------------------------------------------------------------

/** Rows lost to the HTTP-client crash below, reported with the verdicts. */
let clientCrashes = 0;

/**
 * Keep the sweep alive through a crash inside Node's HTTP client.
 *
 * When a server sends `Connection: close` and then ends the socket while
 * undici's response parser is paused, `Parser.finish()` trips
 * `assert(!this.paused)`. That throw comes out of a socket `end` handler, not
 * out of the fetch promise, so no try/catch around `checkUrl` can see it: it
 * lands as an uncaughtException and kills the process. One hostile host out of
 * 2,866 took down a 25-minute read-only sweep at row ~150 this way.
 *
 * The request it belonged to still loses to its own AbortSignal timeout and is
 * reported `unreachable`, so swallowing the assertion costs one row's accuracy
 * rather than the whole run. Anything else stays fatal — a maintenance script
 * that writes to production must not quietly continue past a real bug.
 */
function surviveHttpClientCrash(): void {
  process.on("uncaughtException", (err: NodeJS.ErrnoException) => {
    const pausedParser =
      err?.code === "ERR_ASSERTION" && /undici/.test(err.stack ?? "");
    if (!pausedParser) {
      console.error("\n✖ fatal:", err);
      process.exit(1);
    }
    clientCrashes += 1;
    console.error(`  ! http client assertion ignored (${err.message})`);
  });
}

/** Run `worker` over `items` with at most `width` in flight, in input order. */
async function pool<T, R>(
  items: T[],
  width: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(width, items.length) }, () =>
    (async () => {
      while (true) {
        const i = next++;
        if (i >= items.length) return;
        out[i] = await worker(items[i], i);
      }
    })(),
  );
  await Promise.all(runners);
  return out;
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADER = [
  "domain",
  "tos_url_before",
  "tos_url_after",
  "action",
  "verdict",
  "reason",
  "http_status",
  "final_url",
  "signals",
  "errors",
  "chars",
];

const args = parseArgs(process.argv.slice(2));

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRole) {
  fail(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.",
  );
}
const db = createClient(supabaseUrl, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function readRows(): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += READ_PAGE) {
    let query = db
      .from("site_registry")
      .select("id, domain, name, site_url, tos_url")
      .order("domain", { ascending: true })
      .range(from, from + READ_PAGE - 1);
    if (args.domains) query = query.in("domain", args.domains);

    const { data, error } = await query;
    if (error) throw error;
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < READ_PAGE) break;
    if (args.limit && rows.length >= args.limit) break;
  }
  const withUrl = rows.filter((r) => (r.tos_url ?? "").trim());
  return args.limit ? withUrl.slice(0, args.limit) : withUrl;
}

// ---- replaying a reviewed CSV ---------------------------------------------

/**
 * Whether a recorded reason is HTTP-level evidence, and so safe to write from.
 * Mirrors the `dead` verdicts {@link checkUrl} can still return, so replaying an
 * older CSV cannot resurrect a retired rule: the first sweep's `error_page` rows
 * are ignored here rather than nulled.
 */
function isNullableReason(reason: string): boolean {
  if (reason === "redirect_to_root" || reason === "unparseable") return true;
  const status = /^http_(\d{3})$/.exec(reason);
  return status ? DEAD_STATUSES.has(Number(status[1])) : false;
}

/** One line of the CSV dialect {@link csvCell} writes. */
function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  return cells;
}

interface Reviewed {
  rows: Array<{ domain: string; tosUrl: string; reason: string }>;
  /** Condemned by a rule this script no longer applies — ignored. */
  retired: number;
  /** Lines whose cell count doesn't match the header — ignored. */
  malformed: number;
}

function readReviewedCsv(path: string): Reviewed {
  const lines = readFileSync(path, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length < 2) fail(`${path} has no data rows.`);

  const header = parseCsvLine(lines[0]);
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) fail(`${path} has no "${name}" column — not a verify-registry CSV?`);
    return i;
  };
  const [dom, before, action, reason] = [
    col("domain"),
    col("tos_url_before"),
    col("action"),
    col("reason"),
  ];

  const out: Reviewed = { rows: [], retired: 0, malformed: 0 };
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    if (cells.length !== header.length) {
      out.malformed += 1;
      continue;
    }
    // "nulled" as well as "would-null": re-running an applied CSV is a no-op
    // rather than an error, because the compare-and-swap below already skips
    // every row whose tos_url is gone.
    if (cells[action] !== "would-null" && cells[action] !== "nulled") continue;
    if (!isNullableReason(cells[reason])) {
      out.retired += 1;
      continue;
    }
    out.rows.push({
      domain: cells[dom],
      tosUrl: cells[before],
      reason: cells[reason],
    });
  }
  return out;
}

/**
 * Null exactly the rows a reviewed CSV condemned — no fetching, no re-judging.
 *
 * Each row is written only if it *still* holds the exact URL the review saw, the
 * same compare-and-swap repairTosUrl uses: if the value changed since the sweep,
 * the review no longer describes it and the row is left alone and reported.
 */
async function replayReviewed(path: string): Promise<void> {
  const { rows, retired, malformed } = readReviewedCsv(path);
  console.log(`▸ replaying ${rows.length} condemned row(s) from ${path}`);
  if (retired) {
    console.log(`  ${retired} ignored: condemned by a rule no longer applied`);
  }
  if (malformed) console.log(`  ${malformed} unparseable line(s) ignored`);
  if (rows.length === 0) {
    console.log("\n✅ Nothing to null.\n");
    return;
  }

  const wanted = new Map(rows.map((r) => [r.domain, r]));
  const domains = [...wanted.keys()];
  const current: Row[] = [];
  for (let i = 0; i < domains.length; i += READ_PAGE) {
    const { data, error } = await db
      .from("site_registry")
      .select("id, domain, name, site_url, tos_url")
      .in("domain", domains.slice(i, i + READ_PAGE));
    if (error) throw error;
    current.push(...((data ?? []) as Row[]));
  }

  const target: Row[] = [];
  const drifted: string[] = [];
  for (const row of current) {
    const review = wanted.get(row.domain);
    if (!review) continue;
    const held = (row.tos_url ?? "").trim();
    if (held === review.tosUrl.trim()) target.push(row);
    else if (held) drifted.push(row.domain);
  }
  const absent = domains.length - current.length;

  console.log(
    `\n── ${target.length} row(s) still hold the condemned URL ──` +
      `${drifted.length ? `\n  ${drifted.length} changed since the review, skipped: ${drifted.slice(0, 8).join(", ")}` : ""}` +
      `${absent > 0 ? `\n  ${absent} no longer in the table, skipped` : ""}`,
  );
  for (const row of target.slice(0, 25)) {
    const review = wanted.get(row.domain);
    console.log(
      `  ${row.domain.padEnd(28)} ${(review?.reason ?? "").padEnd(18)} ${row.tos_url}`,
    );
  }
  if (target.length > 25) console.log(`  … and ${target.length - 25} more`);

  if (!args.apply) {
    console.log(`\n▸ DRY RUN — nothing written. Add --apply to null these.\n`);
    return;
  }

  let nulled = 0;
  for (let i = 0; i < target.length; i += WRITE_CHUNK) {
    const ids = target.slice(i, i + WRITE_CHUNK).map((row) => row.id);
    const { error } = await db
      .from("site_registry")
      .update({ tos_url: null })
      .in("id", ids);
    if (error) throw error;
    nulled += ids.length;
    console.log(`  … nulled ${nulled}/${target.length}`);
  }
  console.log(
    `\n✅ ${nulled} row(s) nulled. Each site stays registered; the next scan ` +
      `resolves the real URL through discovery and records it.\n`,
  );
}

async function main() {
  const started = Date.now();
  surviveHttpClientCrash();
  console.log(
    `\n▸ ${args.apply ? "APPLY" : "DRY RUN"} · reading site_registry${
      args.domains ? ` (domains: ${args.domains.join(", ")})` : ""
    }${args.limit ? ` (limit ${args.limit})` : ""}`,
  );

  if (args.from) return replayReviewed(args.from);

  const rows = await readRows();
  if (rows.length === 0) fail("No rows with a tos_url matched.");
  console.log(
    `▸ verifying ${rows.length} rows, ${args.concurrency} at a time (no Jina credits spent)\n`,
  );

  let done = 0;
  const checks = await pool(rows, args.concurrency, async (row) => {
    const check = await checkUrl((row.tos_url ?? "").trim());
    done += 1;
    if (done % 50 === 0 || done === rows.length) {
      const secs = Math.round((Date.now() - started) / 1000);
      console.log(`  … ${done}/${rows.length} (${secs}s)`);
    }
    return check;
  });

  const counts = new Map<Verdict, number>();
  const lines = [CSV_HEADER.join(",")];
  const dead: Array<{ row: Row; check: Check }> = [];

  rows.forEach((row, i) => {
    const check = checks[i];
    counts.set(check.verdict, (counts.get(check.verdict) ?? 0) + 1);
    const isDead = check.verdict === "dead";
    if (isDead) dead.push({ row, check });
    lines.push(
      [
        row.domain,
        row.tos_url,
        isDead ? "" : row.tos_url,
        isDead ? (args.apply ? "nulled" : "would-null") : "keep",
        check.verdict,
        check.reason,
        check.status,
        check.finalUrl,
        check.signals,
        check.errors,
        check.chars,
      ]
        .map(csvCell)
        .join(","),
    );
  });

  mkdirSync(dirname(args.out), { recursive: true });
  writeFileSync(args.out, `${lines.join("\n")}\n`, "utf8");

  const order: Verdict[] = [
    "ok",
    "dead",
    "thin",
    "blocked",
    "unreachable",
    "error",
  ];
  const pct = (n: number) => `${((n / rows.length) * 100).toFixed(1)}%`;
  console.log(`\n── verdicts (${rows.length} rows) ──`);
  for (const verdict of order) {
    const n = counts.get(verdict) ?? 0;
    if (n) console.log(`  ${verdict.padEnd(12)} ${String(n).padStart(5)}  ${pct(n)}`);
  }
  console.log(`\n▸ full before/after written to ${args.out}`);
  if (clientCrashes > 0) {
    console.log(
      `▸ ${clientCrashes} http-client crash(es) survived — those rows read as unreachable`,
    );
  }

  if (dead.length === 0) {
    console.log("\n✅ Nothing dead. No writes needed.\n");
    return;
  }

  // The diff, on screen, before anything is written.
  const preview = dead.slice(0, 25);
  console.log(`\n── ${dead.length} rows to null (showing ${preview.length}) ──`);
  for (const { row, check } of preview) {
    console.log(
      `  ${row.domain.padEnd(28)} ${check.reason.padEnd(18)} ${row.tos_url}`,
    );
  }

  const ratio = dead.length / rows.length;
  if (ratio > MAX_NULL_RATIO && !args.force) {
    fail(
      `${pct(dead.length)} of the rows examined look dead, over the ${(
        MAX_NULL_RATIO * 100
      ).toFixed(0)}% guard. That usually means the network, not the data — ` +
        "check the CSV, then re-run with --force if it is genuinely correct.",
    );
  }

  if (!args.apply) {
    console.log(
      `\n▸ DRY RUN — nothing written. Review ${args.out}, then re-run with --apply.\n`,
    );
    return;
  }

  // Only `tos_url` is touched: the row keeps its id, name and site_url, so the
  // site stays registered and discovery simply falls through to the live ladder.
  let nulled = 0;
  for (let i = 0; i < dead.length; i += WRITE_CHUNK) {
    const ids = dead.slice(i, i + WRITE_CHUNK).map(({ row }) => row.id);
    const { error } = await db
      .from("site_registry")
      .update({ tos_url: null })
      .in("id", ids);
    if (error) throw error;
    nulled += ids.length;
    console.log(`  … nulled ${nulled}/${dead.length}`);
  }

  const secs = Math.round((Date.now() - started) / 1000);
  console.log(
    `\n✅ Nulled ${nulled} dead ToS URLs in ${secs}s. Rows kept; the next successful scan of each site fills the URL back in.\n`,
  );
}

main().catch((err) => {
  console.error("\n✖ verify-registry failed:", err?.message ?? err, "\n");
  process.exit(1);
});
