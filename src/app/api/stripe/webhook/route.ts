import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { getDb } from "@/lib/db";
import { isStripeConfigured } from "@/lib/env";
import type { AppUser } from "@/lib/types";
import type { Database } from "@/lib/db";

// Stripe signature verification needs the Node runtime and the raw body.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function idOf(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

/** Find the user a subscription belongs to: metadata userId, else customer. */
async function resolveSubscriptionUser(
  db: Database,
  sub: Stripe.Subscription,
): Promise<AppUser | null> {
  if (sub.metadata?.userId) {
    const byId = await db.getUserById(sub.metadata.userId);
    if (byId) return byId;
  }
  const customerId = idOf(sub.customer);
  return customerId ? db.getUserByStripeCustomerId(customerId) : null;
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!isStripeConfigured() || !secret) {
    return NextResponse.json({ error: "not_configured" }, { status: 501 });
  }

  const stripe = getStripe();
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "no_signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  const db = getDb();

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId || session.client_reference_id;
      if (userId) {
        await db.updateUser(userId, {
          is_pro: true,
          stripe_customer_id: idOf(session.customer),
          stripe_subscription_id: idOf(session.subscription),
        });
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const target = await resolveSubscriptionUser(db, sub);
      if (target) {
        await db.updateUser(target.id, {
          // past_due stays Pro: Stripe retries on its own dunning schedule, and
          // dropping access on the first decline would cut a paying customer.
          is_pro:
            sub.status === "active" ||
            sub.status === "trialing" ||
            sub.status === "past_due",
          subscription_status: sub.status,
          cancel_at_period_end: sub.cancel_at_period_end,
          current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
          stripe_subscription_id: sub.id,
        });
      }
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      const target = await resolveSubscriptionUser(db, sub);
      if (target) {
        await db.updateUser(target.id, {
          is_pro: false,
          subscription_status: sub.status,
          cancel_at_period_end: false,
          current_period_end: null,
          stripe_subscription_id: null,
        });
      }
      break;
    }
    default:
      break;
  }

  return NextResponse.json({ received: true });
}
