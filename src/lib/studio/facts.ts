import { getDb } from "@/lib/db";
import { riskLevelFromScore, type Scan } from "@/lib/types";
import type { Fact } from "./pack";

export interface FactPack {
  id: string;
  generatedAt: string;
  facts: Fact[];
}

/**
 * Turn scan rows into the closed set of numbers copy is allowed to use.
 *
 * Pure on purpose: the database call lives in buildFactPack, so this is the part
 * under test. Bands come from riskLevelFromScore — the thresholds exist once.
 */
export function factsFromScans(
  scans: Scan[],
  siteCount: number,
  now: string,
): Fact[] {
  const facts: Fact[] = [
    {
      id: "registry.total",
      label: "sites in the registry",
      value: siteCount,
      subject: null,
      source: "site_registry row count",
    },
  ];
  if (scans.length === 0) return facts;

  const scoreOf = (s: Scan) => s.toxicity_score;
  const sorted = [...scans].sort((a, b) => scoreOf(b) - scoreOf(a));
  const worst = sorted[0];
  const best = sorted[sorted.length - 1];
  const total = scans.length;
  const avg = Math.round(scans.reduce((n, s) => n + scoreOf(s), 0) / total);

  const bands = { low: 0, medium: 0, high: 0 };
  const categories = new Map<string, number>();
  let highFindings = 0;
  for (const s of scans) {
    bands[riskLevelFromScore(scoreOf(s))] += 1;
    for (const f of s.findings_json?.findings ?? []) {
      categories.set(f.category, (categories.get(f.category) ?? 0) + 1);
      if (f.severity === "high") highFindings += 1;
    }
  }

  facts.push(
    {
      id: "scans.total",
      label: "documents scanned",
      value: total,
      subject: null,
      source: "scans row count",
    },
    {
      id: "scans.avgScore",
      label: "average toxicity score",
      value: avg,
      subject: null,
      source: "mean of scans.toxicity_score",
    },
    {
      id: "scans.band.high",
      label: "scans in the high band",
      value: bands.high,
      subject: null,
      source: "scans.toxicity_score >= 67",
    },
    {
      id: "scans.band.medium",
      label: "scans in the medium band",
      value: bands.medium,
      subject: null,
      source: "scans.toxicity_score 34-66",
    },
    {
      id: "scans.band.low",
      label: "scans in the low band",
      value: bands.low,
      subject: null,
      source: "scans.toxicity_score <= 33",
    },
    {
      id: "scans.worst",
      label: "highest toxicity score",
      value: scoreOf(worst),
      subject: domainOf(worst),
      source: `scans.id ${worst.id}`,
    },
    {
      id: "scans.best",
      label: "lowest toxicity score",
      value: scoreOf(best),
      subject: domainOf(best),
      source: `scans.id ${best.id}`,
    },
    {
      id: "findings.high",
      label: "high-severity clauses found",
      value: highFindings,
      subject: null,
      source: "findings_json.findings[].severity = high",
    },
  );

  const ranked = [...categories.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  ranked.slice(0, 3).forEach(([category, count], i) => {
    facts.push({
      id: `findings.top${i + 1}`,
      label: "documents containing this clause type",
      value: count,
      subject: category,
      source: "findings_json.findings[].category frequency",
    });
  });

  void now; // reserved: dated facts land here once the calendar mode needs them
  return facts;
}

/** Facts for one scan, for the from-scan mode. */
export function factsFromScan(scan: Scan): Fact[] {
  const findings = scan.findings_json?.findings ?? [];
  const counts = { low: 0, medium: 0, high: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return [
    {
      id: "scan.score",
      label: "toxicity score",
      value: scan.toxicity_score,
      subject: domainOf(scan),
      source: `scans.id ${scan.id}`,
    },
    {
      id: "scan.findings",
      label: "clauses flagged",
      value: findings.length,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
    {
      id: "scan.findings.high",
      label: "high-severity clauses",
      value: counts.high,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
    {
      id: "scan.findings.medium",
      label: "medium-severity clauses",
      value: counts.medium,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
    {
      id: "scan.findings.low",
      label: "low-severity clauses",
      value: counts.low,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
  ];
}

/**
 * Read the database and build the pack. When `scanId` is given the per-scan
 * facts are appended, so a from-scan post can cite both its own numbers and the
 * corpus it sits in.
 */
export async function buildFactPack(opts?: {
  scanId?: string;
}): Promise<FactPack> {
  const db = getDb();
  const now = new Date().toISOString();
  const [scans, counts] = await Promise.all([
    db.listAllScans(),
    db.countSiteEntries(),
  ]);
  const facts = factsFromScans(scans, counts.total, now);
  if (opts?.scanId) {
    const scan = await db.getScanById(opts.scanId);
    if (!scan) throw new Error(`no scan ${opts.scanId}`);
    facts.push(...factsFromScan(scan));
  }
  return { id: `fp_${now}`, generatedAt: now, facts };
}

function domainOf(scan: Scan): string {
  try {
    return new URL(scan.base_url).hostname.replace(/^www\./, "");
  } catch {
    return scan.base_url;
  }
}
