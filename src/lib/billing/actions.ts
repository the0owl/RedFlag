"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { getDb, usingMockDb } from "@/lib/db";
import { isStripeConfigured, APP_URL, PRO_CHECKOUT_ENABLED } from "@/lib/env";
import { isUnlimited } from "@/lib/auth/roles";
import { getStripe } from "@/lib/stripe";

/**
 * Start a Pro subscription.
 * - Checkout disabled (`PRO_CHECKOUT_ENABLED === false`): do nothing. The UI
 *   shows "coming soon", and this guard keeps a direct POST from granting Pro.
 * - Mock mode (no Stripe keys): grant Pro immediately.
 * - Live mode: create a Stripe Checkout session and redirect to it.
 */
export async function startCheckout(): Promise<void> {
  const user = await requireSession();
  if (isUnlimited(user)) redirect("/profile");
  if (!PRO_CHECKOUT_ENABLED) redirect("/profile?soon=1");

  if (!isStripeConfigured()) {
    await getDb().updateUser(user.id, { is_pro: true });
    redirect("/profile?upgraded=1");
  }

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRO_PRICE_ID!, quantity: 1 }],
    customer: user.stripe_customer_id ?? undefined,
    customer_email: user.stripe_customer_id ? undefined : user.email,
    client_reference_id: user.id,
    metadata: { userId: user.id },
    subscription_data: { metadata: { userId: user.id } },
    allow_promotion_codes: true,
    success_url: `${APP_URL}/profile?upgraded=1`,
    cancel_url: `${APP_URL}/profile`,
  });
  if (!session.url) throw new Error("Failed to create checkout session.");
  redirect(session.url);
}

/** Open the Stripe billing portal (live mode) to manage/cancel the plan. */
export async function openBillingPortal(): Promise<void> {
  const user = await requireSession();
  if (!isStripeConfigured() || !user.stripe_customer_id) {
    redirect("/profile");
  }
  const stripe = getStripe();
  const portal = await stripe.billingPortal.sessions.create({
    customer: user.stripe_customer_id!,
    return_url: `${APP_URL}/profile`,
  });
  redirect(portal.url);
}

/**
 * Schedule cancellation at period end (access runs to the end of the paid
 * period). Writes our columns immediately so the page is correct before the
 * webhook lands. Mock mode has no period, so it drops Pro now.
 */
export async function cancelSubscription(): Promise<void> {
  const user = await requireSession();

  if (usingMockDb() || !isStripeConfigured() || !user.stripe_subscription_id) {
    await getDb().updateUser(user.id, {
      is_pro: false,
      subscription_status: "canceled",
      cancel_at_period_end: false,
      current_period_end: null,
      stripe_subscription_id: null,
    });
    revalidatePath("/profile");
    return;
  }

  const stripe = getStripe();
  const sub = await stripe.subscriptions.update(user.stripe_subscription_id, {
    cancel_at_period_end: true,
  });
  await getDb().updateUser(user.id, {
    subscription_status: sub.status,
    cancel_at_period_end: true,
    current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
  });
  revalidatePath("/profile");
}

/** Undo a scheduled cancellation. Mock mode re-grants Pro immediately. */
export async function resumeSubscription(): Promise<void> {
  const user = await requireSession();

  if (usingMockDb() || !isStripeConfigured() || !user.stripe_subscription_id) {
    await getDb().updateUser(user.id, {
      is_pro: true,
      subscription_status: "active",
      cancel_at_period_end: false,
    });
    revalidatePath("/profile");
    return;
  }

  const stripe = getStripe();
  const sub = await stripe.subscriptions.update(user.stripe_subscription_id, {
    cancel_at_period_end: false,
  });
  await getDb().updateUser(user.id, {
    subscription_status: sub.status,
    cancel_at_period_end: false,
    current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
  });
  revalidatePath("/profile");
}
