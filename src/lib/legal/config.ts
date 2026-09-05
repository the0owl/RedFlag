// Single source of truth for every changeable fact the legal pages state.
//
// Nothing in `docs/` hardcodes an address, a price, or a date. If the contact
// domain changes, or Pro is repriced, it changes here (or in `lib/env.ts`) and
// all six documents follow — which is enforced by `legal.test.ts`.

import { FREE_CREDITS_DEFAULT, PRO_PRICE_DISPLAY } from "@/lib/env";
import type { Locale } from "@/lib/types";

/** The service name used throughout the documents. No legal entity is named. */
export const LEGAL_SERVICE_NAME = "ItsFlag AI";

/**
 * Domain the contact mailboxes live on.
 *
 * These addresses appear on public legal pages as the official channel for
 * privacy requests and legal notices, so all three MUST receive mail before
 * launch. An unreachable legal contact is worse than no page at all.
 */
export const LEGAL_DOMAIN = "itsflag.com";

export const LEGAL_CONTACT = {
  /** General questions, billing, and refund requests. */
  support: `support@${LEGAL_DOMAIN}`,
  /** Privacy, data access, and deletion requests. */
  privacy: `privacy@${LEGAL_DOMAIN}`,
  /** Formal legal notices. */
  legal: `legal@${LEGAL_DOMAIN}`,
} as const;

/** Every address printed in the documents. `legal.test.ts` asserts no others appear. */
export const LEGAL_EMAILS: readonly string[] = Object.values(LEGAL_CONTACT);

/** Governing law and forum. No arbitration clause, no class-action waiver. */
export const GOVERNING_LAW = {
  en: {
    jurisdiction: "the State of Delaware, United States",
    courts: "the state and federal courts located in Delaware",
  },
  ar: {
    jurisdiction: "ولاية ديلاوير، الولايات المتحدة الأمريكية",
    courts: "محاكم الولاية والمحاكم الفيدرالية في ديلاوير",
  },
} as const;

/** Effective date of the current revision (YYYY-MM-DD). */
export const LEGAL_UPDATED_ISO = "2026-09-06";

/** The effective date as each locale renders it. */
export const LEGAL_UPDATED: Record<Locale, string> = {
  en: "September 6, 2026",
  ar: "6 سبتمبر 2026",
};

/**
 * Commercial terms, read from the same constants the billing UI uses so the
 * policy can't state a price the product doesn't charge.
 */
export const LEGAL_PRICING = {
  proPrice: PRO_PRICE_DISPLAY,
  freeCredits: FREE_CREDITS_DEFAULT,
  /** Days after the first Pro charge in which a full refund is available. */
  refundWindowDays: 14,
  /** Days within which we answer a privacy request. */
  privacyResponseDays: 30,
} as const;

/** Minimum age to hold an account; under-18s need adult consent to pay. */
export const LEGAL_MIN_AGE = 13;

/**
 * Floor of the liability cap: liability is capped at the greater of the last
 * 12 months of fees or this amount. Localized because it is printed as prose.
 */
export const LIABILITY_CAP: Record<Locale, string> = {
  en: "US$50",
  ar: "50 دولارًا أمريكيًا",
};
