import Link from "next/link";

import { LocaleToggle } from "@/components/layout/locale-toggle";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { getServerI18n } from "@/lib/locale";
import { LEGAL_DOC_PATHS, LEGAL_SERVICE_NAME, getLegalDocs } from "@/lib/legal";
import { cn } from "@/lib/utils";

/**
 * Site-wide footer. Its job is to make the legal documents reachable from every
 * page — a policy nobody can find is not published — and to give public pages a
 * language switch, since they have no user menu.
 *
 * The theme switch sits here too, and not only in the public header, because the
 * header cannot fit both preference pills and both sign-up actions on a phone
 * and the actions win. Themes do not follow the OS in this app
 * (`enableSystem={false}`), so a visitor with no account needs some reachable
 * way to leave the default dark, and the footer is on every public page.
 *
 * Link labels come from the documents themselves, so a retitled document cannot
 * end up with a stale label here.
 */
export function SiteFooter({ className }: { className?: string }) {
  const { locale, dict } = getServerI18n();
  const docs = getLegalDocs(locale);
  const year = new Date().getFullYear();

  return (
    <footer
      className={cn("no-print border-t border-border/60 bg-background", className)}
    >
      <div className="mx-auto w-full max-w-5xl px-4 py-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            {/* The legal identity, not the localized wordmark: this line and the
                copyright below are the only naming the documents rely on. */}
            <p className="text-sm font-semibold tracking-tight text-foreground">
              {LEGAL_SERVICE_NAME}
            </p>
            <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
              {dict.legal.disclaimer}
            </p>
          </div>

          <nav aria-label={dict.legal.heading} className="sm:text-end">
            <ul className="flex flex-col gap-2 sm:items-end">
              {docs.map((doc) => (
                <li key={doc.id}>
                  <Link
                    href={LEGAL_DOC_PATHS[doc.id]}
                    className="text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    {doc.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-8 flex flex-col-reverse items-start gap-4 border-t border-border/60 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            © {year} {LEGAL_SERVICE_NAME}. {dict.legal.rights}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <LocaleToggle locale={locale} />
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  );
}
