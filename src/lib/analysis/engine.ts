import type { AnalysisResult, Locale } from "@/lib/types";
import { prettyDomain } from "@/lib/utils";
import { getDb } from "@/lib/db";
import { buildSampleAnalysis } from "./samples";
import { discoverLegalDoc, normalizeUrl } from "./discovery";
import { lookupRegistryTosUrl, recordDiscoveredTosUrl } from "./registry";
import { fetchReadable } from "./extract";
import { extractVersion, isUnchanged } from "./versioning";
import { looksLikeLegalText } from "./validate";
import { resolveAiConfig, analyzeConsensus } from "./ai";

export interface AnalyzeRequest {
  url?: string;
  manualText?: string;
  language: Locale;
  /**
   * False when the caller has no credits to spend. Discovery and the shared
   * cache still run — a site someone already scanned costs nothing — but a
   * cache miss or a changed document throws `noCredits` instead of paying for
   * a fresh AI consensus. Defaults to true.
   */
  allowFreshAnalysis?: boolean;
  /**
   * True when `url` came from the manual "Terms/Privacy URL" field, i.e. the user
   * is asserting it *is* the document. Discovery then tries it first instead of
   * requiring its path to carry a legal cue the lexicon recognizes — the
   * difference between scanning hosting.com.tr/sozlesmeler/gizlilik and rejecting
   * it as "not a legal URL".
   */
  urlIsLegalDoc?: boolean;
}

export interface AnalyzeOutcome {
  baseUrl: string;
  scannedUrl: string;
  result: AnalysisResult;
  /** Normalized legal-doc URL used as the shared-cache key (null for manual text). */
  canonicalUrl: string | null;
  /** SHA-256 of the analyzed text (null when unavailable, e.g. mock mode). */
  contentHash: string | null;
  /** Parsed "last updated / effective" date (YYYY-MM-DD) or null. */
  effectiveDate: string | null;
  /** True when the result was reused from a prior scan instead of re-analyzed. */
  fromCache: boolean;
}

/** Carries a dictionary error code (see dict.errors) for the API to return. */
export class AnalyzeError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "AnalyzeError";
  }
}

const MIN_MANUAL_CHARS = 80;

/**
 * How many discovered candidates to fetch before giving up. Each attempt is one
 * Jina call, so this bounds worst-case latency while still letting a dead or
 * error-page first choice be recovered from.
 */
const MAX_FETCH_ATTEMPTS = 3;

/**
 * Run a full analysis.
 * - Mock mode (no AI configured): canned, deterministic, offline result.
 * - Live mode: discover the legal doc, extract via Jina, detect its version,
 *   reuse a fresh cached analysis if one exists, otherwise run AI consensus.
 */
export async function runAnalysis(
  req: AnalyzeRequest,
): Promise<AnalyzeOutcome> {
  const manual = (req.manualText || "").trim();
  const rawUrl = (req.url || "").trim();
  const allowFresh = req.allowFreshAnalysis !== false;
  const ai = await resolveAiConfig();

  // ---- Mock path -----------------------------------------------------------
  if (!ai) {
    // Mock results are generated, never cached, so they can't be free.
    if (!allowFresh) throw new AnalyzeError("noCredits");
    const seed = rawUrl || manual.slice(0, 120) || "example.com";
    const baseUrl = rawUrl ? prettyDomain(rawUrl) || rawUrl : "manual";
    const scannedUrl = rawUrl
      ? normalizeUrl(rawUrl) || rawUrl
      : "Manual input";
    return {
      baseUrl,
      scannedUrl,
      result: buildSampleAnalysis(seed, req.language),
      canonicalUrl: rawUrl ? normalizeUrl(rawUrl) : null,
      contentHash: null,
      effectiveDate: null,
      fromCache: false,
    };
  }

  // ---- Live path: manual text ---------------------------------------------
  // Pasted text is analyzed as-is. It isn't tied to a discoverable URL, so it
  // never reads or writes the shared cache (canonicalUrl stays null).
  if (manual.length >= MIN_MANUAL_CHARS) {
    // Pasted text can never be a cache hit, so it always costs a credit.
    if (!allowFresh) throw new AnalyzeError("noCredits");
    const scannedUrl = rawUrl ? normalizeUrl(rawUrl) || rawUrl : "Manual input";
    const baseUrl = rawUrl ? prettyDomain(rawUrl) || "manual" : "manual";
    const version = extractVersion(manual);

    let result: AnalysisResult;
    try {
      result = await analyzeConsensus(ai, manual, req.language);
    } catch (err) {
      console.error("[engine] AI consensus failed (manual):", errMsg(err));
      throw new AnalyzeError("aiUnavailable");
    }

    return {
      baseUrl,
      scannedUrl,
      result,
      canonicalUrl: null,
      contentHash: version.contentHash,
      effectiveDate: version.effectiveDate,
      fromCache: false,
    };
  }

  // ---- Live path: URL ------------------------------------------------------
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) throw new AnalyzeError("invalidUrl");
  const baseUrl = prettyDomain(normalized) || normalized;

  const discovery = await discoverLegalDoc(normalized, {
    // Without credits, discovery stays on the free rungs: the LLM picker and
    // web-search cost tokens, and a site that's already in the cache resolves
    // through the registry / known-site / common-path rungs anyway.
    ai: allowFresh ? ai : null,
    lookupRegistry: lookupRegistryTosUrl,
    trustInput: req.urlIsLegalDoc === true,
  });
  if (!discovery) {
    console.error("[engine] no legal doc found for:", normalized);
    throw new AnalyzeError("noDocsFound");
  }

  // Fetch candidates in order and keep the first whose *content* is really a
  // legal document. A reachable URL proves nothing: sites answer wrong guesses
  // with HTTP 200 plus a "page not found" body, or with a cookie-consent wall.
  // Validating here means a bad candidate costs one retry instead of producing a
  // confident analysis of an error page.
  let documentText = "";
  let canonicalUrl = "";
  let anyFetched = false;

  for (const candidate of discovery.candidates.slice(0, MAX_FETCH_ATTEMPTS)) {
    let text: string;
    try {
      text = await fetchReadable(candidate);
    } catch (err) {
      console.error("[engine] reader fetch failed:", candidate, errMsg(err));
      continue;
    }
    anyFetched = true;

    const verdict = looksLikeLegalText(text);
    if (!verdict.ok) {
      console.error(
        "[engine] candidate rejected:",
        candidate,
        `reason=${verdict.reason} signals=${verdict.signals} errors=${verdict.errors} chars=${text.trim().length}`,
      );
      continue;
    }

    documentText = text;
    canonicalUrl = candidate;
    break;
  }

  if (!documentText) {
    console.error(
      "[engine] no candidate yielded a legal document:",
      normalized,
      `rung=${discovery.rung} tried=${discovery.candidates.slice(0, MAX_FETCH_ATTEMPTS).join(", ")}`,
    );
    // Every candidate was unreadable → a fetch problem; otherwise we did read
    // pages, they just weren't the document we needed.
    throw new AnalyzeError(anyFetched ? "noDocsFound" : "readerFailed");
  }

  const version = extractVersion(documentText);

  // Warm the site registry with what discovery just proved: the next user who
  // scans this domain resolves the ToS URL from the database (rung 2) instead
  // of re-running the probe / scrape / LLM ladder. Runs after content
  // validation, so only a URL we actually read a legal document from is stored.
  //
  // Skipped for a hand-pasted URL: the user may well have given us a cookie or
  // privacy sub-page, and one person's manual entry shouldn't become the whole
  // domain's canonical ToS for everyone else.
  if (req.urlIsLegalDoc !== true) {
    await recordDiscoveredTosUrl(normalized, canonicalUrl);
  }

  // Shared cache: reuse a prior scan for this canonical URL + language when the
  // document's version signals show it hasn't changed since that scan.
  const db = getDb();
  const cached = await db.findCachedAnalysis(canonicalUrl, req.language);
  if (
    cached &&
    isUnchanged(
      {
        effectiveDate: cached.effective_date ?? null,
        contentHash: cached.content_hash ?? "",
      },
      version,
    )
  ) {
    return {
      baseUrl,
      scannedUrl: canonicalUrl,
      result: cached.findings_json,
      canonicalUrl,
      contentHash: version.contentHash,
      effectiveDate: version.effectiveDate,
      fromCache: true,
    };
  }

  // Cache miss or stale → fresh AI consensus.
  if (!allowFresh) throw new AnalyzeError("noCredits");
  let result: AnalysisResult;
  try {
    result = await analyzeConsensus(ai, documentText, req.language);
  } catch (err) {
    console.error("[engine] AI consensus failed:", canonicalUrl, errMsg(err));
    throw new AnalyzeError("aiUnavailable");
  }

  return {
    baseUrl,
    scannedUrl: canonicalUrl,
    result,
    canonicalUrl,
    contentHash: version.contentHash,
    effectiveDate: version.effectiveDate,
    fromCache: false,
  };
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
