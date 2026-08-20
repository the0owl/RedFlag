import { redirect } from "next/navigation";
import Link from "next/link";
import {
  FileCheck2,
  FileX2,
  Globe,
  Percent,
  Plus,
  ShieldAlert,
} from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import { registrableDomain } from "@/lib/analysis/discovery";
import { interpolate } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BackButton } from "@/components/layout/back-button";
import { StatCard } from "../stat-card";
import { AddSiteForm } from "./add-site-form";
import { ImportForm } from "./import-form";
import { SiteRow } from "./site-row";

export const dynamic = "force-dynamic";

/**
 * Rows rendered at once. The registry can grow past what a single page should
 * ship to the browser, so past this the admin filters instead of scrolling.
 */
const MAX_ROWS = 100;

/** How many unregistered domains to suggest. A short worklist, not a backlog. */
const MAX_GAPS = 8;

/**
 * Registrable domain of a scan's stored base_url. That column holds a pretty
 * host ("tiktok.com"), not a URL, so it needs a scheme before parsing. Manual
 * scans store "manual", which has no dot and is filtered out.
 */
function scanDomain(baseUrl: string): string | null {
  const domain = registrableDomain(
    baseUrl.includes("://") ? baseUrl : `https://${baseUrl}`,
  );
  return domain?.includes(".") ? domain : null;
}

/** "twitch.tv" -> "Twitch", a sensible default name for a suggested site. */
function suggestName(domain: string): string {
  const label = domain.split(".")[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function AdminSitesPage({
  searchParams,
}: {
  searchParams: { q?: string; add?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict } = getServerI18n();
  const t = dict.admin.sites;

  if (user.role !== "superadmin") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--risk-high)/0.12)]">
          <ShieldAlert className="h-7 w-7 text-[hsl(var(--risk-high))]" />
        </div>
        <p className="text-muted-foreground">{dict.admin.accessDenied}</p>
        <BackButton href="/" />
      </div>
    );
  }

  const db = getDb();
  const [entries, scans] = await Promise.all([
    db.listSiteEntries(),
    db.listAllScans(),
  ]);

  const withTos = entries.filter((e) => e.tos_url).length;
  const coverage = entries.length
    ? Math.round((withTos / entries.length) * 100)
    : 0;

  // Domains users actually scan that nobody has registered yet — the worklist
  // that turns this page from a list into something actionable.
  const registered = new Set(entries.map((e) => e.domain));
  const gapCounts = new Map<string, number>();
  for (const scan of scans) {
    const domain = scanDomain(scan.base_url);
    if (!domain || registered.has(domain)) continue;
    gapCounts.set(domain, (gapCounts.get(domain) ?? 0) + 1);
  }
  const gaps = [...gapCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_GAPS);

  const query = (searchParams.q ?? "").trim().toLowerCase();
  const matches = query
    ? entries.filter(
        (e) =>
          e.domain.includes(query) || e.name.toLowerCase().includes(query),
      )
    : entries;
  const rows = matches.slice(0, MAX_ROWS);

  const prefillDomain = (searchParams.add ?? "").trim().toLowerCase();
  const prefill = prefillDomain
    ? { name: suggestName(prefillDomain), siteUrl: prefillDomain }
    : undefined;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12">
      <BackButton href="/admin" />

      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      {/* Coverage */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Globe className="h-5 w-5" />}
          label={t.registered}
          value={entries.length}
        />
        <StatCard
          icon={<FileCheck2 className="h-5 w-5" />}
          label={t.withTos}
          value={withTos}
        />
        <StatCard
          icon={<FileX2 className="h-5 w-5" />}
          label={t.missingTos}
          value={entries.length - withTos}
        />
        <StatCard
          icon={<Percent className="h-5 w-5" />}
          label={t.coverage}
          value={`${coverage}%`}
        />
      </div>

      {/* Add or update */}
      <Card className="mt-8 scroll-mt-8" id="add-site">
        <CardHeader>
          <CardTitle className="text-base">{t.addTitle}</CardTitle>
          <CardDescription>{t.addDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Remount on a new prefill so the uncontrolled inputs pick it up. */}
          <AddSiteForm key={prefillDomain} prefill={prefill} />
        </CardContent>
      </Card>

      {/* CSV import */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-base">{t.importTitle}</CardTitle>
          <CardDescription>{t.importDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <ImportForm />
        </CardContent>
      </Card>

      {/* Coverage gaps */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-base">{t.gapsTitle}</CardTitle>
          <CardDescription>{t.gapsDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          {gaps.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.gapsEmpty}</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {gaps.map(([domain, count]) => (
                <li
                  key={domain}
                  className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p dir="ltr" className="truncate text-sm">
                      {domain}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {count === 1
                        ? t.scanCountOne
                        : interpolate(t.scanCount, { count })}
                    </p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link
                      href={`/admin/sites?add=${encodeURIComponent(domain)}#add-site`}
                    >
                      <Plus />
                      {t.addThis}
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* The registry itself */}
      <Card className="mt-8">
        <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="text-base">{t.tableTitle}</CardTitle>
            <CardDescription>{t.tableDesc}</CardDescription>
          </div>
          {/* A GET form: the filter lives in the URL, so it survives a reload
              and needs no client state. */}
          <form className="flex shrink-0 items-center gap-2">
            <Input
              type="search"
              name="q"
              defaultValue={searchParams.q ?? ""}
              placeholder={t.filterPlaceholder}
              aria-label={t.filter}
              className="h-9 sm:w-56"
            />
            <Button type="submit" variant="outline" size="sm">
              {t.filter}
            </Button>
          </form>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          {entries.length === 0 ? (
            <p className="px-6 pb-4 text-sm text-muted-foreground">{t.empty}</p>
          ) : rows.length === 0 ? (
            <div className="flex flex-wrap items-center gap-3 px-6 pb-4 text-sm text-muted-foreground">
              <span>{t.noMatches}</span>
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/sites">{t.clearFilter}</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-y border-border text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-6 py-3 text-start font-medium">
                        {t.colName}
                      </th>
                      <th className="px-4 py-3 text-start font-medium">
                        {t.colDomain}
                      </th>
                      <th className="px-4 py-3 text-start font-medium">
                        {t.colTos}
                      </th>
                      <th className="px-4 py-3 text-start font-medium">
                        {t.colUpdated}
                      </th>
                      <th className="px-6 py-3 text-end font-medium">
                        <span className="sr-only">{t.edit}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((entry) => (
                      <SiteRow key={entry.id} entry={entry} />
                    ))}
                  </tbody>
                </table>
              </div>
              {matches.length > rows.length && (
                <p className="px-6 pt-3 text-xs text-muted-foreground">
                  {interpolate(t.showingSome, {
                    shown: rows.length,
                    total: matches.length,
                  })}
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
