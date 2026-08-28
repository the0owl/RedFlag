import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/encryption";
import { envAiConfig } from "@/lib/env";
import type { AnalysisResult, Finding, Locale, RiskLevel } from "@/lib/types";
import { parseAnalysis } from "./schema";
import { notifyAiFallback } from "./fallback-signal";
import { CATEGORY_KEYS } from "./categories";
import type { PageLink } from "./extract";

export interface AiConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  /**
   * Optional second model on the same provider, tried when a request with
   * `model` fails. Null / absent = no fallback.
   */
  fallbackModel?: string | null;
}

/** Max characters of document text sent to the model (token budget guard). */
const MAX_DOC_CHARS = 24000;

/** How many independent passes the consensus analyzer runs. */
export const CONSENSUS_PASSES = 3;

/**
 * Resolve the active AI provider. Admin-panel settings (decrypted) win; the
 * AI_* env vars are a fallback. Returns null when nothing is configured — the
 * engine then uses the canned mock analyzer.
 */
export async function resolveAiConfig(): Promise<AiConfig | null> {
  const settings = await getDb().getAdminSettings();
  if (
    settings?.api_base_url &&
    settings.api_model_name &&
    settings.encrypted_api_key &&
    settings.iv &&
    settings.auth_tag
  ) {
    try {
      const apiKey = decryptSecret({
        ciphertext: settings.encrypted_api_key,
        iv: settings.iv,
        authTag: settings.auth_tag,
      });
      return {
        baseUrl: settings.api_base_url,
        model: settings.api_model_name,
        apiKey,
        fallbackModel: settings.api_model_name_secondary?.trim() || null,
      };
    } catch {
      // Bad key / missing ENCRYPTION_SECRET_KEY — fall through to env.
    }
  }

  const env = envAiConfig();
  if (env)
    return {
      baseUrl: env.baseUrl,
      model: env.model,
      apiKey: env.apiKey,
      fallbackModel: env.fallbackModel,
    };
  return null;
}

function buildPrompt(locale: Locale) {
  const language = locale === "ar" ? "Arabic" : "English";
  const categoryList = CATEGORY_KEYS.join(", ");
  const system = [
    "You are ItsFlag AI, an expert consumer-rights and privacy lawyer.",
    "You analyze Terms of Service / Privacy Policy text and expose clauses that",
    "harm the user: data sharing, forced arbitration, class-action waivers,",
    "auto-renewal/billing traps, unilateral term changes, broad content licenses,",
    "data retention, and liability limitations.",
    "",
    "Respond with ONLY a JSON object (no markdown fences) of this exact shape:",
    "{",
    '  "toxicity_score": <integer 0-100, higher = more hostile to the user>,',
    '  "summary": "<2-3 sentence plain-language verdict>",',
    '  "findings": [',
    `    { "category": "<one of: ${categoryList}>",`,
    '      "title": "<the trap in one line>",',
    '      "description": "<why it matters to the user>",',
    '      "severity": "low" | "medium" | "high",',
    '      "quote": "<short verbatim excerpt, or omit>" }',
    "  ]",
    "}",
    "",
    "Use exactly one category key per finding from the list above; use \"other\" only when none fit.",
    "Base the score strictly on the clauses present; judge the same document the same way every time.",
    `Write every human-readable string (summary, title, description) in ${language}. Keep "category" as the English key.`,
    "Return 0 findings only if the document is genuinely benign. Do not invent quotes.",
  ].join("\n");
  return { system, language };
}

/**
 * POST one chat-completion request, with the secondary model as a fallback.
 *
 * `validate` turns the model's reply into the caller's result and is part of
 * what can fail: a reply that isn't usable JSON is a failed request, not a
 * result, so it triggers the fallback exactly like an HTTP error or a timeout
 * does. A validator returning a legitimate "no answer" (the picker's null) is
 * not a failure and is returned as-is.
 *
 * When no secondary model is configured this is a plain single attempt and the
 * primary model's error propagates unchanged.
 */
async function requestChatJson<T>(
  config: AiConfig,
  body: Record<string, unknown>,
  timeoutMs: number,
  errorPrefix: string,
  validate: (content: string | undefined) => T,
): Promise<T> {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const fallback = config.fallbackModel?.trim();
  const models = fallback && fallback !== config.model
    ? [config.model, fallback]
    : [config.model];

  let lastError: unknown;
  for (let i = 0; i < models.length; i++) {
    // Tell the client before the retry, not after: the point of the signal is
    // that the user sees the backup animation while the backup model works.
    if (i > 0) notifyAiFallback();
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({ ...body, model: models[i] }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`${errorPrefix}_${res.status}`);
      const data = await res.json();
      return validate(data?.choices?.[0]?.message?.content);
    } catch (err) {
      lastError = err;
      const next = models[i + 1];
      if (next) {
        console.error(
          `[ai] model ${models[i]} failed (${err instanceof Error ? err.message : String(err)}); falling back to ${next}`,
        );
      }
    }
  }
  throw lastError;
}

/**
 * Single AI pass: call the OpenAI-compatible chat endpoint and validate the
 * JSON result. Temperature 0 for maximum determinism (the remaining variance is
 * what the consensus layer averages out).
 */
export async function analyzeOnce(
  config: AiConfig,
  documentText: string,
  locale: Locale,
): Promise<AnalysisResult> {
  const { system } = buildPrompt(locale);
  const truncated = documentText.slice(0, MAX_DOC_CHARS);

  return requestChatJson(
    config,
    {
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `Analyze this document and return the JSON described.\n\n${truncated}`,
        },
      ],
    },
    60000,
    "ai_failed",
    (content) => {
      if (!content) throw new Error("ai_empty");
      return parseAnalysis(content);
    },
  );
}

// --- legal-doc link picker ---------------------------------------------------

/** Max candidate links handed to the picker (token-budget guard). */
const MAX_PICKER_CANDIDATES = 60;

/**
 * Validate a picker reply against the offered candidates. Accepts the model's
 * choice ONLY if it matches a URL we actually provided (ignoring a trailing
 * slash), so a hallucinated or altered URL can never be returned. Handles a
 * JSON `{ "url": … }` reply, a fenced JSON block, or a bare URL in prose.
 */
export function chooseFromModelReply(
  reply: string,
  candidateUrls: string[],
): string | null {
  if (!reply) return null;
  const cleaned = reply.replace(/```(?:json)?/gi, "").trim();

  let picked: string | null = null;
  try {
    const obj = JSON.parse(cleaned) as unknown;
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      const u = (obj as Record<string, unknown>).url;
      if (typeof u === "string" && u.trim()) picked = u.trim();
    }
  } catch {
    // Not JSON — scan for a bare URL below.
  }
  if (!picked) {
    const m = cleaned.match(/https?:\/\/[^\s"'<>)\]]+/);
    if (m) picked = m[0];
  }
  if (!picked) return null;

  if (candidateUrls.includes(picked)) return picked;
  // Tolerate a trailing-slash difference; return the candidate's exact form.
  const strip = (u: string) => u.replace(/\/+$/, "");
  const target = strip(picked);
  return candidateUrls.find((c) => strip(c) === target) ?? null;
}

/**
 * Ask the model to choose the Terms/Privacy page from a list of scraped links.
 * Reuses the analysis provider. The result is guaranteed to be one of the
 * supplied candidates (see chooseFromModelReply); returns null when the model
 * abstains, replies unusably, or (via a thrown error) the request fails.
 */
export async function pickLegalUrl(
  config: AiConfig,
  candidates: PageLink[],
): Promise<string | null> {
  const seen = new Set<string>();
  const list: PageLink[] = [];
  for (const c of candidates) {
    if (!/^https?:\/\//i.test(c.url) || seen.has(c.url)) continue;
    seen.add(c.url);
    const text = (c.text || "").replace(/\s+/g, " ").trim().slice(0, 80);
    list.push({ url: c.url, text });
    if (list.length >= MAX_PICKER_CANDIDATES) break;
  }
  if (list.length === 0) return null;

  const numbered = list
    .map((l, i) => `${i + 1}. ${l.text || "(no text)"} -> ${l.url}`)
    .join("\n");
  const system = [
    "You identify a website's legal document from a list of its links.",
    "Pick the single URL that best points to the Terms of Service / Terms of",
    "Use / User Agreement. If there is none, pick the Privacy Policy. If neither",
    "is present, return an empty string.",
    "Copy the URL verbatim from the list — never invent or modify a URL.",
    'Respond with ONLY JSON: {"url": "<chosen url or empty string>"}.',
  ].join("\n");

  return requestChatJson(
    config,
    {
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: `Links:\n${numbered}` },
      ],
    },
    30000,
    "picker_failed",
    (content) => {
      if (!content) return null;
      return chooseFromModelReply(
        content,
        list.map((l) => l.url),
      );
    },
  );
}

// --- consensus aggregation (pure) --------------------------------------------

const SEVERITY_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

// Pick the "richer" of two same-category findings: higher severity, then longer
// description, then longer quote, then title ascending (deterministic).
function betterInstance(a: Finding, b: Finding): Finding {
  const sr = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  if (sr !== 0) return sr > 0 ? b : a;
  const dl = (b.description?.length ?? 0) - (a.description?.length ?? 0);
  if (dl !== 0) return dl > 0 ? b : a;
  const ql = (b.quote?.length ?? 0) - (a.quote?.length ?? 0);
  if (ql !== 0) return ql > 0 ? b : a;
  return a.title <= b.title ? a : b;
}

/**
 * Combine several independent passes into one consensus result:
 *  - toxicity_score = median of the passes' scores.
 *  - findings = categories present in a majority of passes; each represented by
 *    its richest instance. Ordered by severity, then vote count, then key.
 *  - summary = taken from the pass whose score is nearest the median.
 * A single pass degrades gracefully (majority-of-1 keeps everything).
 */
export function aggregateAnalyses(results: AnalysisResult[]): AnalysisResult {
  if (results.length === 0) throw new Error("no_analyses");
  const n = results.length;
  const threshold = n === 1 ? 1 : Math.floor(n / 2) + 1;

  const med = median(results.map((r) => r.toxicity_score));

  interface Group {
    votes: Set<number>;
    best: Finding;
  }
  const groups = new Map<string, Group>();
  results.forEach((r, passIdx) => {
    for (const f of r.findings) {
      const g = groups.get(f.category);
      if (!g) groups.set(f.category, { votes: new Set([passIdx]), best: f });
      else {
        g.votes.add(passIdx);
        g.best = betterInstance(g.best, f);
      }
    }
  });

  const findings = [...groups.entries()]
    .filter(([, g]) => g.votes.size >= threshold)
    .map(([category, g]) => ({ category, votes: g.votes.size, finding: g.best }))
    .sort(
      (a, b) =>
        SEVERITY_RANK[b.finding.severity] - SEVERITY_RANK[a.finding.severity] ||
        b.votes - a.votes ||
        (a.category < b.category ? -1 : a.category > b.category ? 1 : 0),
    )
    .map((x) => x.finding);

  // Summary from the pass closest to the median (earliest index wins ties).
  let summary = results[0].summary;
  let bestDelta = Infinity;
  for (const r of results) {
    const delta = Math.abs(r.toxicity_score - med);
    if (delta < bestDelta) {
      bestDelta = delta;
      summary = r.summary;
    }
  }

  return { toxicity_score: med, summary, findings };
}

/**
 * Run `passes` independent analyses in parallel and return their consensus.
 * Failed passes are logged and dropped; if every pass fails, throws so the
 * engine can surface `aiUnavailable`.
 */
export async function analyzeConsensus(
  config: AiConfig,
  documentText: string,
  locale: Locale,
  passes: number = CONSENSUS_PASSES,
): Promise<AnalysisResult> {
  const attempts = await Promise.allSettled(
    Array.from({ length: passes }, () =>
      analyzeOnce(config, documentText, locale),
    ),
  );

  const ok: AnalysisResult[] = [];
  for (const a of attempts) {
    if (a.status === "fulfilled") ok.push(a.value);
    else {
      const reason =
        a.reason instanceof Error ? a.reason.message : String(a.reason);
      console.error("[ai] consensus pass failed:", reason);
    }
  }

  if (ok.length === 0) throw new Error("ai_all_failed");
  return aggregateAnalyses(ok);
}
