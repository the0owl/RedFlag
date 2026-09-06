import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AnalysisResult } from "@/lib/types";

// The engine's collaborators are all network- or database-bound, so each is
// stubbed. These tests only care about one thing: whether a caller with no
// credits can still be served, and whether the paid AI call is ever reached.
const analyzeConsensus = vi.fn();
const fetchReadable = vi.fn();
const findCachedAnalysis = vi.fn();
const discoverLegalDoc = vi.fn();
const resolveAiConfig = vi.fn();

vi.mock("@/lib/analysis/ai", () => ({
  resolveAiConfig: () => resolveAiConfig(),
  analyzeConsensus: (...args: unknown[]) => analyzeConsensus(...args),
}));
vi.mock("@/lib/analysis/discovery", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  discoverLegalDoc: (...args: unknown[]) => discoverLegalDoc(...args),
}));
vi.mock("@/lib/analysis/extract", () => ({
  fetchReadable: (...args: unknown[]) => fetchReadable(...args),
}));
vi.mock("@/lib/db", () => ({
  getDb: () => ({ findCachedAnalysis }),
}));
vi.mock("@/lib/analysis/registry", () => ({
  lookupRegistryTosUrl: async () => null,
  recordDiscoveredTosUrl: async () => {},
  repairTosUrl: async () => {},
}));

const { runAnalysis, AnalyzeError } = await import("@/lib/analysis/engine");

const TOS_URL = "https://example.com/terms";

/** Long enough (>1200 chars) and broad enough to pass looksLikeLegalText. */
const TOS_TEXT = [
  "Terms of Service. Last updated: January 1, 2026.",
  "By accessing or using this service you agree to be bound by these terms of",
  "service, which form a binding user agreement between you and the company.",
  "We may terminate your account at our sole discretion and without notice.",
  "You agree to binding arbitration of any dispute and you waive any right to",
  "bring or participate in a class action lawsuit or class-wide proceeding.",
  "We may collect and share your personal data with third parties, including",
  "analytics and advertising partners, as described in our privacy policy.",
  "Your license to use the software is limited, revocable, and non-transferable,",
  "and you grant us a worldwide license to any content that you submit.",
  "Governing law shall be the State of Delaware and jurisdiction and venue lie",
  "exclusively in its courts. The service is provided as is, without warranty",
  "of any kind, and our limitation of liability applies to the fullest extent",
  "permitted by law. You indemnify us against any liability arising from your",
  "use of the service, including claims brought by third parties.",
  "All intellectual property, copyright, and trademark rights in the service",
  "remain ours. Subscription fees automatically renew each billing period until",
  "cancelled, and billing continues until you cancel through your account page.",
  "We retain your information for as long as your account is active, and our",
  "retention schedule is described in the privacy notice. We reserve the right",
  "to modify these terms of use at any time, and continued use of the service",
  "constitutes your acceptance of the modified agreement. Nothing in these",
  "terms and conditions limits rights that cannot be limited by applicable law.",
].join(" ");

const CACHED_RESULT: AnalysisResult = {
  toxicity_score: 64,
  summary: "cached summary",
  findings: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  resolveAiConfig.mockResolvedValue({ provider: "test", apiKey: "k" });
  discoverLegalDoc.mockResolvedValue({
    canonicalUrl: TOS_URL,
    rung: "known-site",
    candidates: [TOS_URL],
  });
  fetchReadable.mockResolvedValue(TOS_TEXT);
  findCachedAnalysis.mockResolvedValue(null);
});

/** A stored scan whose version signals match TOS_TEXT, so it counts as fresh. */
async function cacheHitRow() {
  const { extractVersion } = await import("@/lib/analysis/versioning");
  const version = extractVersion(TOS_TEXT);
  return {
    canonical_url: TOS_URL,
    language: "en",
    findings_json: CACHED_RESULT,
    content_hash: version.contentHash,
    effective_date: version.effectiveDate,
  };
}

describe("runAnalysis with allowFreshAnalysis: false", () => {
  it("serves an unchanged cached scan without calling the AI", async () => {
    findCachedAnalysis.mockResolvedValue(await cacheHitRow());

    const outcome = await runAnalysis({
      url: "example.com",
      language: "en",
      allowFreshAnalysis: false,
    });

    expect(outcome.fromCache).toBe(true);
    expect(outcome.result).toEqual(CACHED_RESULT);
    expect(analyzeConsensus).not.toHaveBeenCalled();
  });

  it("fails with noCredits when nothing is cached", async () => {
    await expect(
      runAnalysis({
        url: "example.com",
        language: "en",
        allowFreshAnalysis: false,
      }),
    ).rejects.toMatchObject({ code: "noCredits" });
    expect(analyzeConsensus).not.toHaveBeenCalled();
  });

  it("fails with noCredits when the cached document has changed", async () => {
    const stale = await cacheHitRow();
    findCachedAnalysis.mockResolvedValue({
      ...stale,
      content_hash: "different-hash",
      effective_date: "2020-01-01",
    });

    await expect(
      runAnalysis({
        url: "example.com",
        language: "en",
        allowFreshAnalysis: false,
      }),
    ).rejects.toBeInstanceOf(AnalyzeError);
    expect(analyzeConsensus).not.toHaveBeenCalled();
  });

  it("keeps discovery off the paid LLM rung", async () => {
    findCachedAnalysis.mockResolvedValue(await cacheHitRow());

    await runAnalysis({
      url: "example.com",
      language: "en",
      allowFreshAnalysis: false,
    });

    expect(discoverLegalDoc).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ai: null }),
    );
  });

  it("rejects pasted text, which can never be a cache hit", async () => {
    await expect(
      runAnalysis({
        manualText: TOS_TEXT,
        language: "en",
        allowFreshAnalysis: false,
      }),
    ).rejects.toMatchObject({ code: "noCredits" });
    expect(analyzeConsensus).not.toHaveBeenCalled();
  });
});

describe("runAnalysis with credits available", () => {
  it("still runs a fresh analysis on a cache miss", async () => {
    analyzeConsensus.mockResolvedValue(CACHED_RESULT);

    const outcome = await runAnalysis({ url: "example.com", language: "en" });

    expect(outcome.fromCache).toBe(false);
    expect(analyzeConsensus).toHaveBeenCalledTimes(1);
  });

  it("passes the live AI config to discovery", async () => {
    analyzeConsensus.mockResolvedValue(CACHED_RESULT);

    await runAnalysis({ url: "example.com", language: "en" });

    expect(discoverLegalDoc).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ai: expect.objectContaining({ provider: "test" }) }),
    );
  });
});
