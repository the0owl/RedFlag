import type { AnalysisResult, Locale } from "@/lib/types";
import { prettyDomain } from "@/lib/utils";
import { getDb } from "@/lib/db";
import { buildSampleAnalysis } from "./samples";
import { discoverLegalDoc, normalizeUrl } from "./discovery";
import { fetchReadable } from "./extract";
import { extractVersion, isUnchanged } from "./versioning";
import { resolveAiConfig, analyzeConsensus } from "./ai";

export interface AnalyzeRequest {
  url?: string;
  manualText?: string;
  language: Locale;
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
const MIN_DOC_CHARS = 200;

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
  const ai = await resolveAiConfig();

  // ---- Mock path -----------------------------------------------------------
  if (!ai) {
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

  const discovery = await discoverLegalDoc(normalized, { ai });
  if (!discovery) {
    console.error("[engine] no legal doc found for:", normalized);
    throw new AnalyzeError("noDocsFound");
  }
  const canonicalUrl = discovery.canonicalUrl;

  // Always fetch the current document — we need its text both to detect version
  // changes and (on a cache miss) to analyze.
  let documentText: string;
  try {
    documentText = await fetchReadable(canonicalUrl);
  } catch (err) {
    console.error("[engine] reader fetch failed:", canonicalUrl, errMsg(err));
    throw new AnalyzeError("readerFailed");
  }
  if (documentText.trim().length < MIN_DOC_CHARS) {
    console.error(
      "[engine] reader returned too little text:",
      canonicalUrl,
      `${documentText.trim().length} chars`,
    );
    throw new AnalyzeError("readerFailed");
  }

  const version = extractVersion(documentText);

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
