import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/brand/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { getServerI18n } from "@/lib/locale";

/**
 * Chrome for the public legal pages.
 *
 * Deliberately outside the `(app)` group: these documents must be readable
 * without an account — a policy you have to sign in to read is not published —
 * so there is no session check and no navbar here.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  const { dict } = getServerI18n();

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="no-print sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4">
          <Link
            href="/"
            aria-label={dict.legal.backToApp}
            className="rounded-md outline-none transition hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo />
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
