import { redirect } from "next/navigation";
import { Check, Crown, Sparkles } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { isUnlimited } from "@/lib/auth/roles";
import { formatDate } from "@/lib/utils";
import { PRO_PRICE_DISPLAY } from "@/lib/env";
import { startCheckout, openBillingPortal } from "@/lib/billing/actions";
import { Button } from "@/components/ui/button";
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
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-6 py-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: { upgraded?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict, locale } = getServerI18n();
  const unlimited = isUnlimited(user);
  const isSuperadmin = user.role === "superadmin";
  const isPro = user.is_pro && !isSuperadmin;
  const isFree = !user.is_pro && !isSuperadmin;

  const planLabel = isSuperadmin
    ? dict.admin.superadmin
    : user.is_pro
      ? dict.profile.pro
      : dict.profile.free;

  const features = [
    dict.pricing.unlimitedScans,
    dict.pricing.fullHistory,
    dict.pricing.priorityAnalysis,
  ];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12">
      {isPro && searchParams.upgraded === "1" && (
        <OneShotToast message={dict.profile.proActive} />
      )}

      <BackButton href="/" />

      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          {dict.profile.title}
        </h1>
        <p className="text-sm text-muted-foreground">{user.email}</p>
      </div>

      {/* Account overview */}
      <Card>
        <CardContent className="divide-y divide-border p-0">
          <Row label={dict.profile.plan}>
            <Badge variant={unlimited ? "default" : "secondary"}>
              {planLabel}
            </Badge>
          </Row>
          <Row label={dict.profile.credits}>
            <span className="font-medium tabular-nums">
              {unlimited ? dict.profile.unlimited : user.scan_credits}
            </span>
          </Row>
          <Row label={dict.profile.memberSince}>
            <span className="text-muted-foreground">
              {formatDate(user.created_at, locale)}
            </span>
          </Row>
        </CardContent>
      </Card>

      {/* Free plan → upgrade offer */}
      {isFree && (
        <Card className="mt-6 overflow-hidden">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-primary" />
              <CardTitle>{dict.pricing.proPlan}</CardTitle>
            </div>
            <CardDescription className="pt-1">
              <span className="text-3xl font-semibold text-foreground">
                {PRO_PRICE_DISPLAY}
              </span>
              <span className="ms-1">{dict.pricing.perMonth}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ul className="space-y-2.5">
              {features.map((f) => (
                <li key={f} className="flex items-center gap-2.5 text-sm">
                  <Check className="h-4 w-4 text-[hsl(var(--risk-low))]" />
                  {f}
                </li>
              ))}
            </ul>
            <form action={startCheckout}>
              <Button type="submit" className="w-full">
                {dict.profile.upgrade}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Paying Pro → manage billing */}
      {isPro && (
        <Card className="mt-6">
          <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <Sparkles className="h-6 w-6 text-primary" />
            </div>
            <div>
              <p className="font-medium">{dict.profile.proActive}</p>
              <p className="text-sm text-muted-foreground">
                {dict.pricing.unlimitedScans}
              </p>
            </div>
            <form action={openBillingPortal}>
              <Button type="submit" variant="outline">
                {dict.profile.manageBilling}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Superadmin → unlimited note */}
      {isSuperadmin && (
        <Card className="mt-6">
          <CardContent className="flex items-center gap-3 p-6">
            <Crown className="h-5 w-5 text-primary" />
            <p className="text-sm text-muted-foreground">
              {dict.profile.unlimited} · {dict.admin.superadmin}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
