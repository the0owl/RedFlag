import { describe, it, expect } from "vitest";
import { aggregateAnalyses } from "@/lib/analysis/ai";
import type { AnalysisResult, Finding, RiskLevel } from "@/lib/types";

const f = (
  category: string,
  severity: RiskLevel,
  title = "t",
  description = "desc",
  quote?: string,
): Finding => ({ category, title, description, severity, quote });

const r = (
  toxicity_score: number,
  findings: Finding[],
  summary = "summary",
): AnalysisResult => ({ toxicity_score, summary, findings });

describe("aggregateAnalyses — score", () => {
  it("takes the median of odd passes", () => {
    expect(aggregateAnalyses([r(72, []), r(85, []), r(74, [])]).toxicity_score).toBe(74);
  });
  it("averages the middle two for even passes", () => {
    expect(aggregateAnalyses([r(70, []), r(80, [])]).toxicity_score).toBe(75);
  });
});

describe("aggregateAnalyses — majority vote", () => {
  it("keeps categories in a majority of passes, drops one-offs", () => {
    const out = aggregateAnalyses([
      r(70, [f("data-sharing", "high"), f("billing", "medium")]),
      r(70, [f("data-sharing", "high"), f("arbitration", "high")]),
      r(70, [f("data-sharing", "medium"), f("billing", "low")]),
    ]);
    const cats = out.findings.map((x) => x.category);
    expect(cats).toContain("data-sharing"); // 3/3
    expect(cats).toContain("billing"); // 2/3
    expect(cats).not.toContain("arbitration"); // 1/3
  });

  it("requires both passes to agree when only two ran", () => {
    const out = aggregateAnalyses([
      r(60, [f("billing", "high"), f("tracking", "low")]),
      r(60, [f("billing", "high")]),
    ]);
    expect(out.findings.map((x) => x.category)).toEqual(["billing"]);
  });
});

describe("aggregateAnalyses — representative selection", () => {
  it("keeps the highest-severity instance of a winning category", () => {
    const out = aggregateAnalyses([
      r(70, [f("data-sharing", "low", "weak")]),
      r(70, [f("data-sharing", "high", "strong")]),
      r(70, [f("data-sharing", "medium", "mid")]),
    ]);
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0].severity).toBe("high");
    expect(out.findings[0].title).toBe("strong");
  });

  it("prefers the richer description on a severity tie", () => {
    const out = aggregateAnalyses([
      r(70, [f("billing", "high", "short", "brief")]),
      r(70, [f("billing", "high", "long", "a much longer explanation here")]),
    ]);
    expect(out.findings[0].description).toBe("a much longer explanation here");
  });
});

describe("aggregateAnalyses — ordering", () => {
  it("orders by severity desc, then votes desc, then category asc", () => {
    const out = aggregateAnalyses([
      r(70, [f("billing", "low"), f("liability", "high"), f("arbitration", "high")]),
      r(70, [f("billing", "low"), f("liability", "high"), f("arbitration", "high")]),
    ]);
    // Two 'high' (arbitration, liability) before the 'low' (billing);
    // the highs tie on votes, so alphabetical: arbitration < liability.
    expect(out.findings.map((x) => x.category)).toEqual([
      "arbitration",
      "liability",
      "billing",
    ]);
  });
});

describe("aggregateAnalyses — degraded single pass", () => {
  it("keeps everything from a lone successful pass", () => {
    const only = r(88, [f("data-sharing", "high"), f("billing", "medium")], "solo");
    const out = aggregateAnalyses([only]);
    expect(out.toxicity_score).toBe(88);
    expect(out.summary).toBe("solo");
    expect(out.findings).toHaveLength(2);
  });
});

describe("aggregateAnalyses — summary", () => {
  it("uses the summary from the pass nearest the median score", () => {
    const out = aggregateAnalyses([
      r(90, [], "A"),
      r(50, [], "B"),
      r(70, [], "C"), // median 70 → this pass
    ]);
    expect(out.summary).toBe("C");
  });
});

describe("aggregateAnalyses — guards", () => {
  it("throws on no analyses", () => {
    expect(() => aggregateAnalyses([])).toThrow();
  });
});
