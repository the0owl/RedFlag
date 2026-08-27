import Link from "next/link";
import { ArrowRight } from "lucide-react";

import type { Dictionary } from "@/i18n/dictionaries/en";
import { LEGAL_DOC_PATHS, getLegalDocs } from "@/lib/legal";
import type { LegalDoc } from "@/lib/legal/types";
import type { Locale } from "@/lib/types";

import { LegalBlockView } from "./legal-block-view";
import { LegalToc } from "./legal-toc";
import { PrintButton } from "./print-button";

/**
 * Renders any of the three legal documents.
 *
 * The documents are typed data (`lib/legal/docs`), so all three pages share one
 * renderer: identical anchors, spacing, and print behaviour, and no chance of a
 * heading style drifting between Terms and Privacy.
 */
export function LegalDocument({
  doc,
  locale,
  dict,
}: {
  doc: LegalDoc;
  locale: Locale;
  dict: Dictionary;
}) {
  const others = getLegalDocs(locale).filter((other) => other.id !== doc.id);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 lg:py-14">
      <header className="border-b border-border pb-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {dict.legal.heading}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {doc.title}
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-muted-foreground">
          {doc.summary}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
          <p className="text-sm text-muted-foreground">
            {dict.legal.lastUpdated}{" "}
            <time dateTime={doc.updatedIso} className="font-medium text-foreground">
              {doc.updated}
            </time>
          </p>
          <PrintButton label={dict.legal.print} />
        </div>
        {locale !== "en" && (
          <p className="mt-4 text-xs leading-6 text-muted-foreground">
            {dict.legal.englishNote}
          </p>
        )}
      </header>

      <div className="mt-8 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
        <LegalToc sections={doc.sections} label={dict.legal.onThisPage} />

        <article className="mt-8 min-w-0 lg:mt-0">
          {doc.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 border-b border-border/60 py-8 first:pt-0 last:border-0 last:pb-0"
            >
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {section.title}
              </h2>
              <div className="mt-4 space-y-4">
                {section.blocks.map((block, index) => (
                  <LegalBlockView key={index} block={block} />
                ))}
              </div>
            </section>
          ))}
        </article>
      </div>

      <footer className="no-print mt-12 border-t border-border pt-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {dict.legal.related}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {others.map((other) => (
            <Link
              key={other.id}
              href={LEGAL_DOC_PATHS[other.id]}
              className="group flex items-start justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">
                  {other.title}
                </span>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                  {other.summary}
                </span>
              </span>
              <ArrowRight
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </footer>
    </div>
  );
}
