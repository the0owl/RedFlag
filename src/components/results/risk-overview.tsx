import type { AnalysisResult, RiskLevel } from "@/lib/types";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { categoryLabel } from "@/lib/analysis/categories";

const SEVERITY_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };
// Chips render high → medium → low so the worst risks read first.
const CHIP_ORDER: RiskLevel[] = ["high", "medium", "low"];

/**
 * A compact "don't want to read it all" panel: a severity tally plus one line
 * per red flag (category + title). Sits above the full findings cards.
 * Renders nothing when there are no findings — the results view already shows
 * its own "no red flags" state in that case.
 */
export function RiskOverview({
  result,
  dict,
}: {
  result: AnalysisResult;
  dict: Dictionary;
}) {
  const findings = result.findings;
  if (findings.length === 0) return null;

  const severityLabel: Record<RiskLevel, string> = {
    low: dict.results.severityLow,
    medium: dict.results.severityMedium,
    high: dict.results.severityHigh,
  };

  const counts: Record<RiskLevel, number> = { low: 0, medium: 0, high: 0 };
  for (const f of findings) counts[f.severity] += 1;

  const ordered = [...findings].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
  );

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">
          {dict.results.overview}
        </h2>
        {/* Severity tally */}
        <div className="flex flex-wrap gap-1.5">
          {CHIP_ORDER.filter((s) => counts[s] > 0).map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: `hsl(var(--risk-${s}))` }}
                aria-hidden
              />
              <span className="tabular-nums">{counts[s]}</span>
              <span className="text-muted-foreground">{severityLabel[s]}</span>
            </span>
          ))}
        </div>
      </div>

      {/* One line per risk */}
      <ul className="space-y-2.5">
        {ordered.map((finding, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span
              className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: `hsl(var(--risk-${finding.severity}))` }}
              aria-hidden
            />
            <p className="text-sm leading-snug text-foreground">
              <span className="text-muted-foreground">
                {categoryLabel(finding.category, dict.categories)}
                {" — "}
              </span>
              {finding.title}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
