import { Fragment } from "react";

import { LEGAL_EMAILS } from "@/lib/legal/config";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Built once from the configured contact addresses. `legal.test.ts` asserts the
// documents print no other address, so this covers every email in the corpus.
const EMAIL_PATTERN = new RegExp(`(${LEGAL_EMAILS.map(escapeRegExp).join("|")})`, "g");
const EMAIL_SET = new Set<string>(LEGAL_EMAILS);

/**
 * Legal prose with the contact addresses turned into mailto links.
 *
 * The documents are plain strings by design — no markup, no markdown — so the
 * only enrichment they need is making an address clickable where it appears.
 */
export function RichText({ text }: { text: string }) {
  const parts = text.split(EMAIL_PATTERN);
  if (parts.length === 1) return <>{text}</>;

  return (
    <>
      {parts.map((part, index) =>
        EMAIL_SET.has(part) ? (
          <a
            key={index}
            href={`mailto:${part}`}
            dir="ltr"
            className="font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {part}
          </a>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}
