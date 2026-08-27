import type { Locale } from "@/lib/types";

import { privacyAr } from "./docs/privacy.ar";
import { privacyEn } from "./docs/privacy.en";
import { refundsAr } from "./docs/refunds.ar";
import { refundsEn } from "./docs/refunds.en";
import { termsAr } from "./docs/terms.ar";
import { termsEn } from "./docs/terms.en";
import type { LegalDoc, LegalDocId } from "./types";

/** Route each document is served at. Used by the footer and by cross-links. */
export const LEGAL_DOC_PATHS: Record<LegalDocId, string> = {
  terms: "/terms",
  privacy: "/privacy",
  refunds: "/refunds",
};

/** Display order in the footer and in the "related documents" strip. */
export const LEGAL_DOC_ORDER: readonly LegalDocId[] = ["terms", "privacy", "refunds"];

const DOCS: Record<LegalDocId, Record<Locale, LegalDoc>> = {
  terms: { en: termsEn, ar: termsAr },
  privacy: { en: privacyEn, ar: privacyAr },
  refunds: { en: refundsEn, ar: refundsAr },
};

/**
 * The document to render. English is authoritative; an unknown locale falls
 * back to it rather than throwing, so a bad cookie can never blank a legal page.
 */
export function getLegalDoc(id: LegalDocId, locale: Locale): LegalDoc {
  const byLocale = DOCS[id];
  return byLocale[locale] ?? byLocale.en;
}

/** All three documents in display order, for footers and related-document strips. */
export function getLegalDocs(locale: Locale): LegalDoc[] {
  return LEGAL_DOC_ORDER.map((id) => getLegalDoc(id, locale));
}

/** Every locale variant of every document — used by the invariant tests. */
export function allLegalDocs(): { id: LegalDocId; locale: Locale; doc: LegalDoc }[] {
  const locales: Locale[] = ["en", "ar"];
  return LEGAL_DOC_ORDER.flatMap((id) =>
    locales.map((locale) => ({ id, locale, doc: DOCS[id][locale] })),
  );
}

export { LEGAL_CONTACT, LEGAL_DOMAIN, LEGAL_SERVICE_NAME, LEGAL_UPDATED } from "./config";
export type { LegalBlock, LegalDoc, LegalDocId, LegalSection } from "./types";
