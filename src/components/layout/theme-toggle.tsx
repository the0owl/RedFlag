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
        "inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-0.5",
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
            title={dict.nav[value]}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {dict.nav[value]}
          </button>
        );
      })}
    </div>
  );
}
