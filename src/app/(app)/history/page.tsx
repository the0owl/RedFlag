import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, ChevronRight } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import { formatDate, prettyDomain } from "@/lib/utils";
import { riskLevelFromScore } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BackButton } from "@/components/layout/back-button";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict, locale } = getServerI18n();
  const scans = await getDb().listScansByUser(user.id);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12">
      <BackButton href="/" />

      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          {dict.history.title}
        </h1>
        <p className="text-sm text-muted-foreground">{dict.history.subtitle}</p>
      </div>

      {scans.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-12 text-center shadow-soft">
          <p className="text-sm text-muted-foreground">{dict.history.empty}</p>
          <Button asChild>
            <Link href="/">{dict.history.emptyCta}</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {scans.map((scan) => {
            const level = riskLevelFromScore(scan.toxicity_score);
            return (
              <Link
                key={scan.id}
                href={`/scan/${scan.id}?from=history`}
                className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-soft transition hover:border-foreground/20 hover:bg-accent/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                  <FileText className="h-5 w-5 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {prettyDomain(scan.base_url) || scan.base_url}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(scan.created_at, locale)}
                  </p>
                </div>
                <Badge variant={level} className="tabular-nums">
                  {scan.toxicity_score}
                </Badge>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
