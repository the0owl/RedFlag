import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { LocaleToggle } from "@/components/layout/locale-toggle";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { getServerI18n } from "@/lib/locale";

/**
 * Header for visitors with no session. Deliberately not the app Navbar: there is
 * no user menu to hang the language and theme controls off, so they live here
 * instead, and the only two destinations are sign-in and sign-in.
 *
 * Mobile priority order, decided once and enforced by the breakpoints below:
 * the two sign-up actions outrank the two preference controls, because a first
 * visit that cannot find the sign-in link is a lost visit while a first visit in
 * the wrong theme is only a mildly annoying one. So at 375px both pills step out
 * of the header and both actions stay. Nothing is lost: the footer carries the
 * same two controls, the same components writing the same cookies, on every
 * public page.
 */
export function PublicNav() {
  const { locale, dict } = getServerI18n();

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4">
        <Link
          href="/"
          aria-label="ItsFlag AI"
          className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Logo />
        </Link>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <LocaleToggle locale={locale} className="hidden sm:inline-flex" />
          <ThemeToggle className="hidden sm:inline-flex" />
          <Button asChild variant="ghost" size="sm" className="px-2 sm:px-3">
            <Link href="/login">{dict.landing.nav.signIn}</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/login">{dict.landing.nav.getStarted}</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
