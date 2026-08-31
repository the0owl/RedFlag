import { redirect } from "next/navigation";
import Link from "next/link";
import { Users, FileText, Crown, ShieldAlert, Globe, Inbox } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import { prettyDomain, formatDate } from "@/lib/utils";
import { isUnlimited } from "@/lib/auth/roles";
import { saveAiSettings } from "@/lib/admin/actions";
import { overdueGrants } from "@/lib/admin/overdue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { OneShotToast } from "@/components/feedback/one-shot-toast";
import { BackButton } from "@/components/layout/back-button";
import { ProToggle } from "./pro-toggle";
import { ImageProviderCard } from "./image-provider-card";
import { StatCard } from "./stat-card";
import { OverdueBanner } from "./overdue-banner";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: { saved?: string; error?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict, locale } = getServerI18n();

  // Server-side role gate.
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
  const [users, scans, settings, pendingRequests] = await Promise.all([
    db.listUsers(),
    db.listAllScans(),
    db.getAdminSettings(),
    db.countPendingProRequests(),
  ]);

  const proUsers = users.filter((u) => u.is_pro).length;
  const overdue = overdueGrants(users);

  const domainCounts = new Map<string, number>();
  for (const s of scans) {
    const d = prettyDomain(s.base_url) || s.base_url;
    domainCounts.set(d, (domainCounts.get(d) ?? 0) + 1);
  }
  const topDomains = [...domainCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const hasKey = Boolean(settings?.encrypted_api_key);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12">
      {(searchParams.saved === "1" || searchParams.saved === "image") && (
        <OneShotToast message={dict.admin.settingsSaved} />
      )}
      {searchParams.error === "encryption" && (
        <OneShotToast message={dict.admin.encryptionMissing} type="error" />
      )}

      <BackButton href="/" />

      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          {dict.admin.title}
        </h1>
        <p className="text-sm text-muted-foreground">{dict.admin.subtitle}</p>
      </div>

      {/* Stats */}
      <OverdueBanner
        users={overdue}
        dict={dict.admin.proRequests}
        locale={locale}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Users className="h-5 w-5" />}
          label={dict.admin.totalUsers}
          value={users.length}
        />
        <StatCard
          icon={<FileText className="h-5 w-5" />}
          label={dict.admin.totalScans}
          value={scans.length}
        />
        <StatCard
          icon={<Crown className="h-5 w-5" />}
          label={dict.admin.proUsers}
          value={proUsers}
        />
        <Link
          href="/admin/pro-requests"
          className="rounded-[12px] transition-opacity hover:opacity-80"
        >
          <StatCard
            icon={<Inbox className="h-5 w-5" />}
            label={dict.admin.proRequests.navTitle}
            value={pendingRequests}
          />
        </Link>
      </div>

      {/* Site registry */}
      <Card className="mt-8">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="text-base">
              {dict.admin.sites.navTitle}
            </CardTitle>
            <CardDescription>{dict.admin.sites.navDesc}</CardDescription>
          </div>
          <Button asChild variant="outline" className="shrink-0">
            <Link href="/admin/sites">
              <Globe />
              {dict.admin.sites.open}
            </Link>
          </Button>
        </CardHeader>
      </Card>

      {/* Top domains */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-base">{dict.admin.topDomains}</CardTitle>
        </CardHeader>
        <CardContent>
          {topDomains.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {dict.admin.noDomains}
            </p>
          ) : (
            <ul className="space-y-3">
              {topDomains.map(([domain, count]) => {
                const pct = Math.round((count / scans.length) * 100);
                return (
                  <li key={domain} className="flex items-center gap-3">
                    <span className="w-40 shrink-0 truncate text-sm">
                      {domain}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-12 shrink-0 text-end text-sm tabular-nums text-muted-foreground">
                      {count}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* AI provider settings */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-base">{dict.admin.aiSettings}</CardTitle>
          <CardDescription>{dict.admin.aiSettingsDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={saveAiSettings} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="api_base_url">{dict.admin.apiBaseUrl}</Label>
              <Input
                id="api_base_url"
                name="api_base_url"
                dir="ltr"
                defaultValue={settings?.api_base_url ?? ""}
                placeholder={dict.admin.apiBaseUrlPlaceholder}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="api_model_name">{dict.admin.modelName}</Label>
              <Input
                id="api_model_name"
                name="api_model_name"
                dir="ltr"
                defaultValue={settings?.api_model_name ?? ""}
                placeholder={dict.admin.modelNamePlaceholder}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="api_model_name_secondary">
                {dict.admin.modelNameSecondary}
              </Label>
              <Input
                id="api_model_name_secondary"
                name="api_model_name_secondary"
                dir="ltr"
                defaultValue={settings?.api_model_name_secondary ?? ""}
                placeholder={dict.admin.modelNameSecondaryPlaceholder}
              />
              <p className="text-xs text-muted-foreground">
                {dict.admin.modelNameSecondaryHint}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="api_key">{dict.admin.apiKey}</Label>
              <Input
                id="api_key"
                name="api_key"
                type="password"
                dir="ltr"
                autoComplete="off"
                placeholder={dict.admin.apiKeyPlaceholder}
              />
              <p className="text-xs text-muted-foreground">
                {hasKey ? dict.admin.apiKeySet : dict.admin.apiKeyNone}
              </p>
            </div>
            <Button type="submit">{dict.admin.saveSettings}</Button>
          </form>
        </CardContent>
      </Card>

      {/* Image provider settings — a separate service from the analysis model */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-base">Image provider</CardTitle>
          <CardDescription>
            A separate service from the analysis model. Used by the content
            studio to generate background plates. Leave empty to render without
            plates.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ImageProviderCard
            baseUrl={settings?.image_api_base_url ?? null}
            model={settings?.image_api_model_name ?? null}
            hasKey={Boolean(settings?.image_encrypted_api_key)}
          />
        </CardContent>
      </Card>

      {/* User management */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-base">
            {dict.admin.userManagement}
          </CardTitle>
          <CardDescription>{dict.admin.userManagementDesc}</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-border text-start text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-6 py-3 text-start font-medium">
                    {dict.admin.user}
                  </th>
                  <th className="px-4 py-3 text-start font-medium">
                    {dict.admin.role}
                  </th>
                  <th className="px-4 py-3 text-end font-medium">
                    {dict.admin.creditsCol}
                  </th>
                  <th className="px-6 py-3 text-end font-medium">
                    {dict.admin.proCol}
                  </th>
                  <th className="px-6 py-3 text-end font-medium">
                    {dict.admin.proRequests.proUntilCol}
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSuper = u.role === "superadmin";
                  return (
                    <tr
                      key={u.id}
                      className="border-b border-border/60 last:border-0"
                    >
                      <td className="max-w-[16rem] truncate px-6 py-3">
                        {u.email}
                      </td>
                      <td className="px-4 py-3">
                        {isSuper ? (
                          <Badge variant="default">
                            {dict.admin.superadmin}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">
                            {dict.admin.user}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums text-muted-foreground">
                        {isUnlimited(u) ? "∞" : u.scan_credits}
                      </td>
                      <td className="px-6 py-3">
                        <div className="flex justify-end">
                          {isSuper ? (
                            <Badge variant="secondary">
                              {dict.profile.unlimited}
                            </Badge>
                          ) : (
                            <ProToggle userId={u.id} isPro={u.is_pro} />
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3 text-end text-xs text-muted-foreground">
                        {/* Blank for a user who is not Pro; "indefinite" for Pro
                            granted straight from the toggle, which has no window. */}
                        {!u.is_pro
                          ? ""
                          : u.pro_grant_ends_at
                            ? formatDate(u.pro_grant_ends_at, locale)
                            : dict.admin.proRequests.indefinite}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
