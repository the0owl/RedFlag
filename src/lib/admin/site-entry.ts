import { normalizeUrl, registrableDomain } from "@/lib/analysis/discovery";
import type { SiteEntryInput } from "@/lib/db";
import { parseSiteCsv, type SiteCsvProblem } from "./csv";

/**
 * Validation and normalization for site-registry rows, shared by the single-row
 * admin form and the CSV importer so both accept exactly the same input.
 *
 * The important invariant: `domain` is *derived* from the site URL, never typed.
 * Discovery looks a site up by `registrableDomain(scannedUrl)`, so a hand-typed
 * key ("www.Example.com ") would store a row that never matches a scan.
 */

export type SiteEntryProblem =
  | "missingName"
  | "invalidSiteUrl"
  | "invalidTosUrl"
  | "duplicateInFile";

export interface RawSiteEntry {
  name: string;
  siteUrl: string;
  tosUrl?: string;
}

export type NormalizedSiteEntry =
  | { ok: true; value: SiteEntryInput }
  | { ok: false; problem: SiteEntryProblem };

/**
 * Drop a lone trailing slash, so `example.com` and `https://example.com/` store
 * the same string. `normalizeUrl` appends one to a bare host; the curated seed
 * rows don't have it, and a registry that shows both forms looks broken.
 * Anything with a real path or query is left untouched.
 */
function tidyUrl(url: string): string {
  try {
    return url.endsWith("/") && new URL(url).pathname === "/"
      ? url.slice(0, -1)
      : url;
  } catch {
    return url;
  }
}

/**
 * Validate one admin-entered site.
 *
 * The ToS URL is deliberately *not* required to sit on the site's own domain:
 * reddit.com's user agreement lives on redditinc.com, and that cross-domain case
 * is exactly the kind of URL the registry exists to record.
 */
export function normalizeSiteEntry(raw: RawSiteEntry): NormalizedSiteEntry {
  const name = raw.name.trim();
  if (!name) return { ok: false, problem: "missingName" };

  const siteUrl = normalizeUrl(raw.siteUrl);
  const domain = siteUrl && registrableDomain(siteUrl);
  if (!siteUrl || !domain) return { ok: false, problem: "invalidSiteUrl" };

  const rawTos = (raw.tosUrl ?? "").trim();
  let tosUrl: string | null = null;
  if (rawTos) {
    const normalized = normalizeUrl(rawTos);
    if (!normalized) return { ok: false, problem: "invalidTosUrl" };
    tosUrl = tidyUrl(normalized);
  }

  return {
    ok: true,
    value: { domain, name, site_url: tidyUrl(siteUrl), tos_url: tosUrl },
  };
}

/** A CSV row that didn't make it in, with the line number to show the admin. */
export interface SkippedRow {
  line: number;
  problem: SiteEntryProblem;
}

export type PreparedImport =
  | { ok: false; problem: SiteCsvProblem }
  | { ok: true; entries: SiteEntryInput[]; skipped: SkippedRow[] };

/**
 * Turn CSV text into rows ready for `upsertSiteEntries`.
 *
 * Bad rows are skipped and reported rather than failing the whole file: a
 * hundred-row export with two typos should import ninety-eight sites and tell
 * the admin which two lines to fix.
 *
 * Duplicates *within one file* are first-wins. Later ones are reported instead
 * of silently overwriting, because whichever row won would be arbitrary from the
 * admin's point of view. (Duplicates against rows already in the database are a
 * different case — those are intentional updates, and upsert handles them.)
 */
export function prepareSiteImport(csvText: string): PreparedImport {
  const parsed = parseSiteCsv(csvText);
  if (!parsed.ok) return { ok: false, problem: parsed.problem };

  const entries: SiteEntryInput[] = [];
  const skipped: SkippedRow[] = [];
  const seen = new Set<string>();

  for (const row of parsed.rows) {
    const result = normalizeSiteEntry(row);
    if (!result.ok) {
      skipped.push({ line: row.line, problem: result.problem });
      continue;
    }
    if (seen.has(result.value.domain)) {
      skipped.push({ line: row.line, problem: "duplicateInFile" });
      continue;
    }
    seen.add(result.value.domain);
    entries.push(result.value);
  }

  return { ok: true, entries, skipped };
}
