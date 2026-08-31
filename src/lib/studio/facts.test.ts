import { describe, it, expect } from "vitest";
import { factsFromScans } from "./facts";
import type { Scan } from "@/lib/types";

function scan(
  id: string,
  url: string,
  score: number,
  findings: Array<[string, "low" | "medium" | "high"]> = [],
): Scan {
  return {
    id,
    user_id: "u1",
    base_url: `https://${url}`,
    scanned_url: `https://${url}/terms`,
    toxicity_score: score,
    findings_json: {
      toxicity_score: score,
      summary: "s",
      findings: findings.map(([category, severity]) => ({
        category,
        title: "t",
        description: "d",
        severity,
      })),
    },
    language: "en",
    created_at: "2026-08-20T00:00:00.000Z",
  };
}

const scans = [
  scan("s1", "alpha.com", 82, [
    ["data-sharing", "high"],
    ["arbitration", "high"],
    ["unilateral-changes", "medium"],
  ]),
  scan("s2", "beta.com", 41, [["data-sharing", "medium"]]),
  scan("s3", "gamma.com", 12, [["retention", "low"]]),
];

const NOW = "2026-08-31T00:00:00.000Z";

describe("factsFromScans", () => {
  it("reports the scan count", () => {
    const f = find(factsFromScans(scans, 500, NOW), "scans.total");
    expect(f.value).toBe(3);
  });

  it("reports the registry size", () => {
    expect(find(factsFromScans(scans, 500, NOW), "registry.total").value).toBe(
      500,
    );
  });

  it("averages the score as an integer", () => {
    // (82 + 41 + 12) / 3 = 45
    expect(find(factsFromScans(scans, 500, NOW), "scans.avgScore").value).toBe(
      45,
    );
  });

  it("counts scans per band using the shipped thresholds", () => {
    const facts = factsFromScans(scans, 500, NOW);
    expect(find(facts, "scans.band.high").value).toBe(1);
    expect(find(facts, "scans.band.medium").value).toBe(1);
    expect(find(facts, "scans.band.low").value).toBe(1);
  });

  it("names the worst and best scan with score and domain", () => {
    const worst = find(factsFromScans(scans, 500, NOW), "scans.worst");
    expect(worst.value).toBe(82);
    expect(worst.subject).toBe("alpha.com");
    const best = find(factsFromScans(scans, 500, NOW), "scans.best");
    expect(best.value).toBe(12);
    expect(best.subject).toBe("gamma.com");
  });

  it("ranks the most common finding categories", () => {
    const top = find(factsFromScans(scans, 500, NOW), "findings.top1");
    expect(top.subject).toBe("data-sharing");
    expect(top.value).toBe(2);
  });

  it("counts high-severity findings across all scans", () => {
    expect(find(factsFromScans(scans, 500, NOW), "findings.high").value).toBe(
      2,
    );
  });

  it("gives every fact a source string and an id", () => {
    for (const f of factsFromScans(scans, 500, NOW)) {
      expect(f.id).toMatch(/\S/);
      expect(f.source).toMatch(/\S/);
      expect(typeof f.label).toBe("string");
    }
  });

  it("returns only the registry fact when there are no scans", () => {
    const facts = factsFromScans([], 500, NOW);
    expect(facts.map((f) => f.id)).toEqual(["registry.total"]);
  });
});

function find(facts: ReturnType<typeof factsFromScans>, id: string) {
  const f = facts.find((x) => x.id === id);
  if (!f) throw new Error(`no fact ${id}`);
  return f;
}
