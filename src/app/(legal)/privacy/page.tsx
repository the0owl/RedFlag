import type { Metadata } from "next";

import { LegalPage, legalMetadata } from "../legal-page";

export function generateMetadata(): Metadata {
  return legalMetadata("privacy");
}

export default function PrivacyPage() {
  return <LegalPage id="privacy" />;
}
