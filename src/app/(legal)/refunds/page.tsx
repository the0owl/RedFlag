import type { Metadata } from "next";

import { LegalPage, legalMetadata } from "../legal-page";

export function generateMetadata(): Metadata {
  return legalMetadata("refunds");
}

export default function RefundsPage() {
  return <LegalPage id="refunds" />;
}
