import type { AnalysisResult, RiskLevel } from "@/lib/types";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { categoryLabel } from "@/lib/analysis/categories";
import { Badge } from "@/components/ui/badge";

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
    // A tally and a ruled list, not a card: this is a table of contents for the
    // findings below it, so it groups with rules and mono numerals only.
    <section className="mt-10 border-t border-border pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {dict.results.overview}
        </h2>
        {/* Severity tally. Severity is carried by the badge variants. */}
        <div className="flex flex-wrap gap-1.5">
          {CHIP_ORDER.filter((s) => counts[s] > 0).map((s) => (
            <Badge key={s} variant={s} className="gap-1.5">
              <span className="font-mono tabular-nums">{counts[s]}</span>
              <span>{severityLabel[s]}</span>
            </Badge>
          ))}
        </div>
      </div>

      {/* One ruled line per risk */}
      <ul className="mt-4 divide-y divide-border border-t border-border">
        {ordered.map((finding, i) => (
          <li
            key={i}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-3"
          >
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {categoryLabel(finding.category, dict.categories)}
              {" · "}
              <span style={{ color: `hsl(var(--risk-${finding.severity}))` }}>
                {severityLabel[finding.severity]}
              </span>
            </span>
            <p className="min-w-0 flex-1 text-sm leading-snug text-foreground">
              {finding.title}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
