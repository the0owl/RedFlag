import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { riskLevelFromScore } from "@/lib/types";

export interface RecentScan {
  id: string;
  domain: string;
  score: number;
  /** Pre-formatted on the server so this stays a dumb presentational row. */
  when: string;
  flags: number;
}

/**
 * The three most recent scans, as a ruled ledger rather than three cards. Same
 * visual grammar as `/history` — mono score tinted by risk level, domain, date —
 * so the strip reads as a window onto that page instead of a second design for
 * the same data. Renders nothing at all when the user has never scanned, which
 * is the only honest thing an activity list can do when there is no activity.
 */
export function RecentScans({
  items,
  title,
  allLabel,
  flagsLabel,
}: {
  items: RecentScan[];
  title: string;
  allLabel: string;
  flagsLabel: string;
}) {
  if (items.length === 0) return null;

  return (
    <section className="border-b border-border/60 bg-secondary/40">
      <div className="mx-auto max-w-5xl px-4 py-12 lg:py-14">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-sm font-medium text-foreground">{title}</h2>
          <Link
            href="/history"
            className="inline-flex items-center gap-1 rounded text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {allLabel}
            <ArrowRight className="size-3.5 rtl:rotate-180" />
          </Link>
        </div>

        <ul className="mt-5 divide-y divide-border border-t border-border">
          {items.map((scan) => {
            const level = riskLevelFromScore(scan.score);
            return (
              <li key={scan.id}>
                <Link
                  href={`/scan/${scan.id}`}
                  className="group flex items-center gap-4 py-4 text-sm transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span
                    className="w-10 shrink-0 font-mono text-base font-semibold tabular-nums"
                    style={{ color: `hsl(var(--risk-${level}))` }}
                  >
                    {scan.score}
                  </span>
                  <span
                    dir="ltr"
                    className="min-w-0 flex-1 truncate font-mono text-foreground"
                  >
                    {scan.domain}
                  </span>
                  <span className="hidden shrink-0 text-muted-foreground sm:inline">
                    {scan.flags} {flagsLabel}
                  </span>
                  <span className="w-28 shrink-0 text-end font-mono text-xs text-muted-foreground">
                    {scan.when}
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
