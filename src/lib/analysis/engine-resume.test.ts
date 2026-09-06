/**
 * The engine's half of the stale-curated-URL fix: when every candidate discovery
 * offered fails content validation, call the continuation, analyze what the
 * ladder finds, and correct the row that misled us.
 *
 * Pinned by the adobe.com failure — registry row `https://www.adobe.com/terms`
 * (HTTP 404) made the scan report "couldn't find a Terms page" while
 * /legal/terms.html was two seconds away. 57% of the 2,865 registry rows are the
 * same shape of guess, so this path is load-bearing, not an edge case.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AnalysisResult } from "@/lib/types";

const analyzeConsensus = vi.fn();
const fetchReadable = vi.fn();
const findCachedAnalysis = vi.fn();
const discoverLegalDoc = vi.fn();
const resolveAiConfig = vi.fn();
const recordDiscoveredTosUrl = vi.fn();
const repairTosUrl = vi.fn();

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
  recordDiscoveredTosUrl: (...args: unknown[]) =>
    recordDiscoveredTosUrl(...args),
  repairTosUrl: (...args: unknown[]) => repairTosUrl(...args),
}));

const { runAnalysis } = await import("@/lib/analysis/engine");
const { SiteBlockedError } = await import("@/lib/analysis/discovery");

const DEAD_URL = "https://www.adobe.example/terms";
const REAL_URL = "https://www.adobe.example/legal/terms.html";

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

/** What Adobe's /terms actually answers with: readable, and not the document. */
const NOT_FOUND_TEXT =
  "Page not found. Error 404. The page you requested could not be found. " +
  "Try the home page or use search to find what you were looking for.";

const VERDICT: AnalysisResult = {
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

/** Reader responses keyed by URL; anything unlisted throws like a dead fetch. */
function reader(map: Record<string, string>) {
  return async (url: string) => {
    const text = map[url];
    if (text === undefined) throw new Error("reader_failed_404");
    return text;
  };
}

/** A rung-2 result whose single candidate is wrong, plus the ladder behind it. */
function staleRegistryHit(resumed: unknown) {
  return {
    canonicalUrl: DEAD_URL,
    rung: "known-site",
    candidates: [DEAD_URL],
    continue: vi.fn().mockResolvedValue(resumed),
  };
}

const LADDER_FOUND = {
  canonicalUrl: REAL_URL,
  rung: "common-path",
  candidates: [REAL_URL],
};

beforeEach(() => {
  vi.clearAllMocks();
  resolveAiConfig.mockResolvedValue({ provider: "test", apiKey: "k" });
  analyzeConsensus.mockResolvedValue(VERDICT);
  findCachedAnalysis.mockResolvedValue(null);
});

describe("runAnalysis — resuming discovery past a stale curated URL", () => {
  it("analyzes the document the skipped rungs found", async () => {
    discoverLegalDoc.mockResolvedValue(staleRegistryHit(LADDER_FOUND));
    fetchReadable.mockImplementation(
      reader({ [DEAD_URL]: NOT_FOUND_TEXT, [REAL_URL]: TOS_TEXT }),
    );

    const outcome = await runAnalysis({
      url: "adobe.example",
      language: "en",
    });

    expect(outcome.scannedUrl).toBe(REAL_URL);
    expect(outcome.canonicalUrl).toBe(REAL_URL);
    expect(outcome.result).toEqual(VERDICT);
  });

  it("resumes when the curated URL is unreadable, not just invalid", async () => {
    // A real 404 makes the reader throw rather than hand back an error page.
    discoverLegalDoc.mockResolvedValue(staleRegistryHit(LADDER_FOUND));
    fetchReadable.mockImplementation(reader({ [REAL_URL]: TOS_TEXT }));

    const outcome = await runAnalysis({ url: "adobe.example", language: "en" });

    expect(outcome.scannedUrl).toBe(REAL_URL);
  });

  it("corrects the registry row that sent it to the dead page", async () => {
    discoverLegalDoc.mockResolvedValue(staleRegistryHit(LADDER_FOUND));
    fetchReadable.mockImplementation(
      reader({ [DEAD_URL]: NOT_FOUND_TEXT, [REAL_URL]: TOS_TEXT }),
    );

    await runAnalysis({ url: "adobe.example", language: "en" });

    expect(repairTosUrl).toHaveBeenCalledWith(
      expect.any(String),
      DEAD_URL,
      REAL_URL,
    );
  });

  it("never asks for the continuation when the first candidate validates", async () => {
    // The fast path has to stay fast: 2,865 rows exist to skip the ladder, and a
    // correct row must not pay for probes nobody will read.
    const discovery = staleRegistryHit(LADDER_FOUND);
    discoverLegalDoc.mockResolvedValue(discovery);
    fetchReadable.mockImplementation(reader({ [DEAD_URL]: TOS_TEXT }));

    const outcome = await runAnalysis({ url: "adobe.example", language: "en" });

    expect(discovery.continue).not.toHaveBeenCalled();
    expect(repairTosUrl).not.toHaveBeenCalled();
    expect(outcome.scannedUrl).toBe(DEAD_URL);
  });

  it("leaves the row untouched when the resumed document fails too", async () => {
    // Nothing was proven right, so nothing gets written. A row that is merely
    // unverified is more useful than one overwritten with a second guess.
    discoverLegalDoc.mockResolvedValue(staleRegistryHit(LADDER_FOUND));
    fetchReadable.mockImplementation(
      reader({ [DEAD_URL]: NOT_FOUND_TEXT, [REAL_URL]: NOT_FOUND_TEXT }),
    );

    await expect(
      runAnalysis({ url: "adobe.example", language: "en" }),
    ).rejects.toMatchObject({ code: "noDocsFound" });
    expect(repairTosUrl).not.toHaveBeenCalled();
  });

  it("reports noDocsFound when the ladder finds nothing either", async () => {
    discoverLegalDoc.mockResolvedValue(staleRegistryHit(null));
    fetchReadable.mockImplementation(reader({ [DEAD_URL]: NOT_FOUND_TEXT }));

    await expect(
      runAnalysis({ url: "adobe.example", language: "en" }),
    ).rejects.toMatchObject({ code: "noDocsFound" });
  });

  it("reports readerFailed when nothing at all could be read", async () => {
    discoverLegalDoc.mockResolvedValue(staleRegistryHit(LADDER_FOUND));
    fetchReadable.mockImplementation(reader({}));

    await expect(
      runAnalysis({ url: "adobe.example", language: "en" }),
    ).rejects.toMatchObject({ code: "readerFailed" });
  });

  it("reports a bot wall discovered on the way rather than 'no documents'", async () => {
    // The site refused to show itself, which is not evidence it has no policies.
    const discovery = {
      canonicalUrl: DEAD_URL,
      rung: "known-site",
      candidates: [DEAD_URL],
      continue: vi.fn().mockRejectedValue(new SiteBlockedError(DEAD_URL)),
    };
    discoverLegalDoc.mockResolvedValue(discovery);
    fetchReadable.mockImplementation(reader({ [DEAD_URL]: NOT_FOUND_TEXT }));

    await expect(
      runAnalysis({ url: "adobe.example", language: "en" }),
    ).rejects.toMatchObject({ code: "siteBlocked" });
  });

  it("offers every failed candidate for repair, letting the registry decide", async () => {
    // Rung 1 tries the pasted URL and keeps the curated one as backup, so either
    // could be the row's value. The engine doesn't know which; repairTosUrl only
    // writes when a URL is still what the row holds.
    const pasted = "https://www.adobe.example/sozlesmeler/gizlilik";
    discoverLegalDoc.mockResolvedValue({
      canonicalUrl: pasted,
      rung: "direct",
      candidates: [pasted, DEAD_URL],
      continue: vi.fn().mockResolvedValue(LADDER_FOUND),
    });
    fetchReadable.mockImplementation(
      reader({
        [pasted]: NOT_FOUND_TEXT,
        [DEAD_URL]: NOT_FOUND_TEXT,
        [REAL_URL]: TOS_TEXT,
      }),
    );

    await runAnalysis({
      url: pasted,
      language: "en",
      urlIsLegalDoc: true,
    });

    expect(repairTosUrl).toHaveBeenCalledTimes(2);
    expect(repairTosUrl).toHaveBeenCalledWith(
      expect.any(String),
      pasted,
      REAL_URL,
    );
    expect(repairTosUrl).toHaveBeenCalledWith(
      expect.any(String),
      DEAD_URL,
      REAL_URL,
    );
  });
});
