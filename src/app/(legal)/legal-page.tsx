import type { Metadata } from "next";

import { LegalDocument } from "@/components/legal/legal-document";
import { LEGAL_DOC_PATHS, LEGAL_SERVICE_NAME, getLegalDoc } from "@/lib/legal";
import type { LegalDocId } from "@/lib/legal/types";
import { getServerI18n } from "@/lib/locale";

/**
 * Shared body of the three legal routes. Each `page.tsx` is a two-line adapter,
 * so /terms, /privacy, and /refunds cannot drift apart in markup, metadata, or
 * locale handling.
 *
 * Not a route itself — Next.js only treats `page`, `layout`, and `route` files
 * as routable.
 */

/** Title and description follow the active locale's document. */
export function legalMetadata(id: LegalDocId): Metadata {
  const { locale } = getServerI18n();
  const doc = getLegalDoc(id, locale);

  return {
    title: `${doc.title} · ${LEGAL_SERVICE_NAME}`,
    description: doc.summary,
    alternates: { canonical: LEGAL_DOC_PATHS[id] },
    openGraph: {
      title: `${doc.title} · ${LEGAL_SERVICE_NAME}`,
      description: doc.summary,
      url: LEGAL_DOC_PATHS[id],
      type: "article",
    },
  };
}

export function LegalPage({ id }: { id: LegalDocId }) {
  const { locale, dict } = getServerI18n();
  return <LegalDocument doc={getLegalDoc(id, locale)} locale={locale} dict={dict} />;
}
