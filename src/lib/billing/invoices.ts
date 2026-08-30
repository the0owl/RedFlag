import type { AppUser } from "@/lib/types";
import { usingMockDb } from "@/lib/db";
import { getStripe } from "@/lib/stripe";

export interface Invoice {
  id: string;
  number: string | null;
  created: string; // ISO
  amountPaid: number; // minor units, as Stripe reports them
  currency: string;
  status: string | null;
  hostedUrl: string | null;
  pdfUrl: string | null;
}

// Stripe's zero-decimal currencies: the minor unit IS the unit, so dividing by
// 100 would render a hundredth of the real charge.
const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg",
  "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);

/** Format a Stripe minor-unit amount as localized currency. Pure. */
export function formatInvoiceAmount(
  minor: number,
  currency: string,
  locale: string,
): string {
  const zero = ZERO_DECIMAL.has(currency.toLowerCase());
  const value = zero ? minor : minor / 100;
  try {
    // `-u-nu-latn`, not plain `ar`: a price is a number the reader compares
    // against another price, and the brand rule is Western digits in both
    // locales. The currency symbol and its placement still localize.
    return new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : "en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(value);
  } catch {
    // Unknown currency code -> Intl throws; a plain string still informs.
    return `${value} ${currency.toUpperCase()}`;
  }
}

/**
 * The account's most recent invoices, mapped to our own type so the card has no
 * Stripe import. Empty in mock mode or without a customer id, and wrapped so a
 * Stripe outage renders an empty state instead of 500-ing the account page.
 */
export async function listInvoices(user: AppUser): Promise<Invoice[]> {
  if (usingMockDb() || !user.stripe_customer_id) return [];
  try {
    const stripe = getStripe();
    const res = await stripe.invoices.list({
      customer: user.stripe_customer_id,
      limit: 12,
    });
    return res.data.map((inv) => ({
      id: inv.id,
      number: inv.number ?? null,
      created: new Date(inv.created * 1000).toISOString(),
      amountPaid: inv.amount_paid,
      currency: inv.currency,
      status: inv.status ?? null,
      hostedUrl: inv.hosted_invoice_url ?? null,
      pdfUrl: inv.invoice_pdf ?? null,
    }));
  } catch {
    return [];
  }
}
