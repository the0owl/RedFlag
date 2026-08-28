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
 */
export function PublicNav() {
  const { locale, dict } = getServerI18n();

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link
          href="/"
          aria-label="ItsFlag AI"
          className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Logo />
        </Link>

        <div className="flex items-center gap-1.5">
          <LocaleToggle locale={locale} />
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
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
