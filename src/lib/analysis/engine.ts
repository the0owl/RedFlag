import type { AnalysisResult, Locale } from "@/lib/types";
import { prettyDomain } from "@/lib/utils";
import { buildSampleAnalysis } from "./samples";
import {
  discoverLegalUrls,
  looksLikeLegalDoc,
  normalizeUrl,
} from "./discovery";
import { fetchReadable } from "./extract";
import { resolveAiConfig, analyzeWithAi } from "./ai";

export interface AnalyzeRequest {
  url?: string;
  manualText?: string;
  language: Locale;
}

export interface AnalyzeOutcome {
  baseUrl: string;
  scannedUrl: string;
  result: AnalysisResult;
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
 * - Live mode: discover the legal doc, extract via Jina, analyze with the AI.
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
    };
  }

  // ---- Live path -----------------------------------------------------------
  let documentText: string;
  let scannedUrl: string;
  let baseUrl: string;

  if (manual.length >= MIN_MANUAL_CHARS) {
    documentText = manual;
    scannedUrl = rawUrl ? normalizeUrl(rawUrl) || rawUrl : "Manual input";
    baseUrl = rawUrl ? prettyDomain(rawUrl) || "manual" : "manual";
  } else {
    const normalized = normalizeUrl(rawUrl);
    if (!normalized) throw new AnalyzeError("invalidUrl");
    baseUrl = prettyDomain(normalized) || normalized;

    let target = normalized;
    if (!looksLikeLegalDoc(normalized)) {
      const candidates = await discoverLegalUrls(normalized);
      if (candidates.length === 0) throw new AnalyzeError("noDocsFound");
      target = candidates[0];
    }
    scannedUrl = target;

    try {
      documentText = await fetchReadable(target);
    } catch {
      throw new AnalyzeError("scanFailed");
    }
    if (documentText.trim().length < MIN_DOC_CHARS) {
      throw new AnalyzeError("scanFailed");
    }
  }

  let result: AnalysisResult;
  try {
    result = await analyzeWithAi(ai, documentText, req.language);
  } catch {
    throw new AnalyzeError("scanFailed");
  }

  return { baseUrl, scannedUrl, result };
}
