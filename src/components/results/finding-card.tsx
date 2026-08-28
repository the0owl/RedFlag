import { Badge } from "@/components/ui/badge";
import type { Finding } from "@/lib/types";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { categoryLabel } from "@/lib/analysis/categories";

export function FindingCard({
  finding,
  dict,
}: {
  finding: Finding;
  dict: Dictionary;
}) {
  const severityLabel = {
    low: dict.results.severityLow,
    medium: dict.results.severityMedium,
    high: dict.results.severityHigh,
  }[finding.severity];

  return (
    // Severity rides the leading edge as a 2px rule, so the card is legible as
    // low/medium/high before the badge is read. No elevation: this is a static
    // surface on the report sheet.
    <div
      className="rounded-lg border border-border border-s-2 bg-card p-5"
      style={{ borderInlineStartColor: `hsl(var(--risk-${finding.severity}))` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {categoryLabel(finding.category, dict.categories)}
          </p>
          <h3 className="font-semibold leading-snug tracking-[-0.02em] text-foreground">
            {finding.title}
          </h3>
        </div>
        <Badge variant={finding.severity} className="shrink-0">
          {severityLabel}
        </Badge>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {finding.description}
      </p>
      {finding.quote && (
        <blockquote className="mt-4 border-s border-border ps-3 text-sm italic leading-relaxed text-muted-foreground/90">
          “{finding.quote}”
        </blockquote>
      )}
    </div>
  );
}
