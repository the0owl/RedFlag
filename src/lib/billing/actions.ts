"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { isStripeConfigured, APP_URL } from "@/lib/env";
import { isUnlimited } from "@/lib/auth/roles";
import { getStripe } from "@/lib/stripe";

/**
 * Start a Pro subscription.
 * - Mock mode (no Stripe keys): grant Pro immediately.
 * - Live mode: create a Stripe Checkout session and redirect to it.
 */
export async function startCheckout(): Promise<void> {
  const user = await requireSession();
  if (isUnlimited(user)) redirect("/profile");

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
