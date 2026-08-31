import { Crown } from "lucide-react";
import type { AppUser } from "@/lib/types";
import type { Dictionary } from "@/i18n";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";
import { PRO_PRICE_DISPLAY, PRO_CHECKOUT_ENABLED } from "@/lib/env";
import {
  startCheckout,
  openBillingPortal,
  cancelSubscription,
  resumeSubscription,
} from "@/lib/billing/actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { ProSoonButton } from "./pro-soon-button";

export function PlanCard({
  user,
  dict,
  locale,
}: {
  user: AppUser;
  dict: Dictionary["profile"];
  locale: string;
}) {
  const t = dict;
  const isSuperadmin = user.role === "superadmin";
  const renews = user.current_period_end
    ? formatDate(user.current_period_end, locale)
    : "";

  // Order matters: past_due is still Pro and must not fall to the upgrade offer.
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Crown className="h-5 w-5 text-primary" />
          {t.plan ?? "Plan"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isSuperadmin ? (
          <p className="text-sm text-muted-foreground">{t.unlimited}</p>
        ) : user.subscription_status === "past_due" ? (
          <>
            <p className="text-sm text-destructive">{t.paymentProblem}</p>
            <form action={openBillingPortal}>
              <PendingButton label={t.managePaymentMethod} variant="outline" />
            </form>
          </>
        ) : user.is_pro && user.cancel_at_period_end ? (
          <>
            <p className="text-sm text-muted-foreground">
              {renews ? interpolate(t.proUntil, { date: renews }) : t.pro}
            </p>
            <form action={resumeSubscription}>
              <PendingButton label={t.resumePlan} />
            </form>
          </>
        ) : user.is_pro ? (
          <>
            <p className="text-sm text-muted-foreground">
              {renews ? interpolate(t.renewsOn, { date: renews }) : t.proActive}
            </p>
            <div className="flex flex-wrap gap-2">
              <form action={cancelSubscription}>
                <PendingButton label={t.cancelPlan} variant="outline" />
              </form>
              <form action={openBillingPortal}>
                <PendingButton label={t.managePaymentMethod} variant="ghost" />
              </form>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm">
              <span className="text-2xl font-semibold text-foreground">
                {PRO_PRICE_DISPLAY}
              </span>{" "}
              <span className="text-muted-foreground">{t.pro}</span>
            </p>
            {PRO_CHECKOUT_ENABLED ? (
              <form action={startCheckout}>
                <PendingButton label={t.upgrade} />
              </form>
            ) : (
              // Checkout is off until Stripe is live; the real form above is
              // restored by flipping PRO_CHECKOUT_ENABLED.
              <ProSoonButton label={t.upgrade} message={t.proComingSoon} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
