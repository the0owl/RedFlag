"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", Icon: Sun },
  { value: "dark", Icon: Moon },
] as const;

/**
 * Standalone light/dark switch for screens with no user menu (the login page).
 * A segmented control rather than a single toggle, because on a first visit the
 * current theme is worth showing, not just the one click away from it.
 *
 * The words "Light" and "Dark" are dropped in favour of the glyphs alone, to the
 * same end as the locale switch's `EN`/`AR`: a sun and a moon are legible in
 * both dictionaries and neither reflows when the page changes language. The
 * label still reaches assistive tech and hover through `aria-label`/`title`.
 *
 * `mounted` guards against a hydration mismatch: next-themes reads the stored
 * preference on the client, so `resolvedTheme` is undefined during SSR and the
 * first render. Rendering the frame without a selection until then keeps the
 * layout from shifting.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { dict } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return (
    <div
      className={cn(
        "inline-flex h-7 items-center rounded-md border border-border bg-card p-0.5",
        className,
      )}
      role="group"
      aria-label={dict.nav.theme}
    >
      {OPTIONS.map(({ value, Icon }) => {
        const active = mounted && resolvedTheme === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setTheme(value)}
            aria-pressed={active}
            aria-label={dict.nav[value]}
            title={dict.nav[value]}
            className={cn(
              "inline-flex h-6 w-8 items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
              active
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
