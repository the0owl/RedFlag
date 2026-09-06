import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AnalysisResult } from "@/lib/types";

// Guards the case behind "0/100, and the summary says this isn't the terms
// page": a guessed path (site.com/terms) that reads legal enough to pass
// content validation but holds no terms. The scan must fail instead of
// rendering a zero score, and must not teach the registry that URL.
const analyzeConsensus = vi.fn();
const fetchReadable = vi.fn();
const findCachedAnalysis = vi.fn();
const discoverLegalDoc = vi.fn();
const resolveAiConfig = vi.fn();
const recordDiscoveredTosUrl = vi.fn();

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
  recordDiscoveredTosUrl: (...args: unknown[]) => recordDiscoveredTosUrl(...args),
  repairTosUrl: async () => {},
}));

const { runAnalysis } = await import("@/lib/analysis/engine");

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

const EMPTY_VERDICT: AnalysisResult = {
  toxicity_score: 0,
  summary: "This is not a terms of service page, so there is nothing to score.",
  findings: [],
};

const REAL_VERDICT: AnalysisResult = {
  toxicity_score: 41,
  summary: "Some risky clauses.",
  findings: [
    {
      category: "arbitration",
      title: "Binding arbitration",
      description: "Disputes go to arbitration.",
      severity: "high",
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  resolveAiConfig.mockResolvedValue({ provider: "test", apiKey: "k" });
  discoverLegalDoc.mockResolvedValue({
    canonicalUrl: TOS_URL,
    rung: "common-path",
    candidates: [TOS_URL],
  });
  fetchReadable.mockResolvedValue(TOS_TEXT);
  findCachedAnalysis.mockResolvedValue(null);
});

describe("runAnalysis on a page with nothing to score", () => {
  it("fails with notLegalDoc instead of returning a zero score", async () => {
    analyzeConsensus.mockResolvedValue(EMPTY_VERDICT);

    await expect(
      runAnalysis({ url: "example.com", language: "en" }),
    ).rejects.toMatchObject({ code: "notLegalDoc" });
  });

  it("does not record the URL as the domain's canonical ToS", async () => {
    analyzeConsensus.mockResolvedValue(EMPTY_VERDICT);

    await runAnalysis({ url: "example.com", language: "en" }).catch(() => {});

    expect(recordDiscoveredTosUrl).not.toHaveBeenCalled();
  });

  it("fails the same way for pasted text", async () => {
    analyzeConsensus.mockResolvedValue(EMPTY_VERDICT);

    await expect(
      runAnalysis({ manualText: TOS_TEXT, language: "en" }),
    ).rejects.toMatchObject({ code: "notLegalDoc" });
  });

  it("rejects a cached scan that has no verdict", async () => {
    const { extractVersion } = await import("@/lib/analysis/versioning");
    const version = extractVersion(TOS_TEXT);
    findCachedAnalysis.mockResolvedValue({
      canonical_url: TOS_URL,
      language: "en",
      findings_json: EMPTY_VERDICT,
      content_hash: version.contentHash,
      effective_date: version.effectiveDate,
    });

    await expect(
      runAnalysis({ url: "example.com", language: "en" }),
    ).rejects.toMatchObject({ code: "notLegalDoc" });
  });

  it("still returns and records a real verdict", async () => {
    analyzeConsensus.mockResolvedValue(REAL_VERDICT);

    const outcome = await runAnalysis({ url: "example.com", language: "en" });

    expect(outcome.result).toEqual(REAL_VERDICT);
    expect(recordDiscoveredTosUrl).toHaveBeenCalledWith(
      expect.any(String),
      TOS_URL,
    );
  });
});
