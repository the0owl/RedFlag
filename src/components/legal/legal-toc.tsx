import type { LegalSection } from "@/lib/legal/types";

/**
 * In-page navigation for a legal document. Sticky beside the text on large
 * screens, a plain collapsible list above it on small ones.
 *
 * Anchors are section ids, which `legal.test.ts` keeps unique, URL-safe, and
 * identical across locales — so a link shared in one language resolves in the
 * other.
 */
export function LegalToc({
  sections,
  label,
}: {
  sections: LegalSection[];
  label: string;
}) {
  return (
    <>
      {/* Small screens: out of the way until asked for. */}
      <details className="no-print group rounded-2xl border border-border bg-card p-4 shadow-soft lg:hidden">
        <summary className="cursor-pointer list-none text-sm font-semibold text-foreground marker:content-none">
          <span className="flex items-center justify-between gap-2">
            {label}
            <span className="text-xs font-normal text-muted-foreground group-open:hidden">
              {sections.length}
            </span>
          </span>
        </summary>
        <TocList sections={sections} className="mt-3" />
      </details>

      {/* Large screens: always visible, tracks the reader down the page. */}
      <nav
        aria-label={label}
        className="no-print hidden self-start lg:sticky lg:top-24 lg:block lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto"
      >
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <TocList sections={sections} />
      </nav>
    </>
  );
}

function TocList({
  sections,
  className,
}: {
  sections: LegalSection[];
  className?: string;
}) {
  return (
    <ol className={className}>
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            className="block rounded-md py-1.5 text-sm leading-snug text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  );
}
