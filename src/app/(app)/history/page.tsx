import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import { formatDate, prettyDomain } from "@/lib/utils";
import { riskLevelFromScore, type RiskLevel } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BackButton } from "@/components/layout/back-button";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict, locale } = getServerI18n();
  const scans = await getDb().listScansByUser(user.id);

  const severityLabel: Record<RiskLevel, string> = {
    low: dict.results.severityLow,
    medium: dict.results.severityMedium,
    high: dict.results.severityHigh,
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12">
      <BackButton href="/" />

      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
          {dict.history.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {dict.history.subtitle}
        </p>
      </div>

      {scans.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-card p-12 text-center">
          <p className="text-sm text-muted-foreground">{dict.history.empty}</p>
          <Button asChild>
            <Link href="/">{dict.history.emptyCta}</Link>
          </Button>
        </div>
      ) : (
        <div>
          {/* Ledger header. Column labels only earn their space once the row
              has room to line up under them. */}
          <div className="hidden items-center gap-4 border-b border-border pb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:flex">
            <span className="min-w-0 flex-1">{dict.history.document}</span>
            <span className="w-32">{dict.history.date}</span>
            <span className="w-36 text-end">{dict.history.score}</span>
            <span className="w-4" aria-hidden="true" />
          </div>

          <div className="divide-y divide-border">
            {scans.map((scan) => {
              const level = riskLevelFromScore(scan.toxicity_score);
              return (
                <Link
                  key={scan.id}
                  href={`/scan/${scan.id}?from=history`}
                  className="group flex items-center gap-4 py-5 transition-colors hover:bg-secondary/60 active:bg-secondary"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {prettyDomain(scan.base_url) || scan.base_url}
                    </p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground sm:hidden">
                      {formatDate(scan.created_at, locale)}
                    </p>
                  </div>
                  <p className="hidden w-32 font-mono text-xs text-muted-foreground sm:block">
                    {formatDate(scan.created_at, locale)}
                  </p>
                  {/* w-36, not w-24: the score and its severity pill share this
                      cell, and "Medium" at a three-digit score needs 122px. A
                      tighter column pushed the number left into the date. */}
                  <div className="flex w-36 items-center justify-end gap-3">
                    <span
                      className="font-mono text-2xl font-semibold tabular-nums leading-none"
                      style={{ color: `hsl(var(--risk-${level}))` }}
                    >
                      {scan.toxicity_score}
                    </span>
                    <Badge variant={level} className="hidden sm:inline-flex">
                      {severityLabel[level]}
                    </Badge>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
