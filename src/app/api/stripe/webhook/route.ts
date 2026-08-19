import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { getDb } from "@/lib/db";
import { isStripeConfigured } from "@/lib/env";

// Stripe signature verification needs the Node runtime and the raw body.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function idOf(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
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
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      let target = sub.metadata?.userId
        ? await db.getUserById(sub.metadata.userId)
        : null;
      if (!target) {
        const customerId = idOf(sub.customer);
        if (customerId) target = await db.getUserByStripeCustomerId(customerId);
      }
      if (target) {
        await db.updateUser(target.id, {
          is_pro: false,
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
