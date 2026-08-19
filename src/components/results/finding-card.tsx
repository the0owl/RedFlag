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
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {categoryLabel(finding.category, dict.categories)}
          </p>
          <h3 className="font-medium leading-snug text-foreground">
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
        <blockquote className="mt-3 border-s-2 border-border ps-3 text-sm italic leading-relaxed text-muted-foreground/90">
          “{finding.quote}”
        </blockquote>
      )}
    </div>
  );
}
