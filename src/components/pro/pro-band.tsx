import { Crown } from "lucide-react";
import type { AppUser, ProRequest } from "@/lib/types";
import type { Dictionary } from "@/i18n";
import { interpolate } from "@/i18n";
import { isUnlimited } from "@/lib/auth/roles";
import { canRequestPro } from "@/lib/pro/guards";
import { PRO_CHECKOUT_ENABLED } from "@/lib/env";
import { formatDate } from "@/lib/utils";
import { startCheckout } from "@/lib/billing/actions";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { ProRequestDialog } from "./pro-request-dialog";
import { ProSoonButton } from "./pro-soon-button";

/**
 * The Pro offer on the signed-in home page, as one hairline-ruled strip between
 * the scanner and the target grid.
 *
 * It exists because /profile was the only place a free user could learn Pro
 * exists, and nobody opens their account page to discover a plan. The strip
 * leads with the credit count rather than the price: the reason to care is the
 * limit the user is already living with, and that number is a fact about their
 * account, not an advertisement.
 *
 * Deliberately not a card and not coloured: it sits in the same section rhythm
 * as the grid below it, so the page still reads as scanner-first. It disappears
 * entirely for anyone with unlimited access, and its buttons mirror the plan
 * card's exactly — same labels, same primary/outline split — so the two
 * surfaces cannot drift into offering different things.
 */
export function ProBand({
  user,
  latestRequest,
  dict,
  locale,
}: {
  user: AppUser;
  latestRequest: ProRequest | null;
  dict: Dictionary;
  locale: string;
}) {
  // Superadmins and Pro users have nothing to buy. No upsell to people who
  // already paid, and none to the person who runs the place.
  if (isUnlimited(user)) return null;

  const t = dict.pro;
  const askBlocked = canRequestPro(user, latestRequest);
  const pending = askBlocked === "alreadyPending" && latestRequest;

  const body = pending
    ? interpolate(dict.profile.proRequestPending, {
        date: formatDate(latestRequest.created_at, locale),
      })
    : user.scan_credits > 0
      ? interpolate(t.bandBody, { count: user.scan_credits })
      : t.bandBodyEmpty;

  return (
    <section className="border-b border-border/60 bg-secondary/40">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Crown className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{t.bandTitle}</p>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {askBlocked === null && <ProRequestDialog />}
          {PRO_CHECKOUT_ENABLED ? (
            <form action={startCheckout}>
              <PendingButton
                label={dict.profile.upgrade}
                variant={askBlocked === null ? "outline" : "default"}
              />
            </form>
          ) : (
            // Checkout is off until Stripe is live; flipping PRO_CHECKOUT_ENABLED
            // restores the real form above, here and on the plan card together.
            <ProSoonButton
              label={dict.profile.upgrade}
              message={dict.profile.proComingSoon}
              variant={askBlocked === null ? "outline" : "default"}
            />
          )}
        </div>
      </div>
    </section>
  );
}
