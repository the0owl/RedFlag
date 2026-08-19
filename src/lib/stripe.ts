import Stripe from "stripe";
import { isStripeConfigured } from "@/lib/env";

let client: Stripe | null = null;

/** The Stripe server SDK. Throws if Stripe isn't configured (live mode only). */
export function getStripe(): Stripe {
  if (!isStripeConfigured()) {
    throw new Error("Stripe is not configured.");
  }
  if (!client) {
    // apiVersion omitted -> the SDK uses its pinned default.
    client = new Stripe(process.env.STRIPE_SECRET_KEY!);
  }
  return client;
}
