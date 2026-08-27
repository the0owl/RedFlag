"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Languages } from "lucide-react";

import { useI18n } from "@/components/providers/i18n-provider";
import { setLocale } from "@/lib/locale-actions";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Locale; key: "english" | "arabic" }[] = [
  { value: "en", key: "english" },
  { value: "ar", key: "arabic" },
];

/**
 * Language switch for pages with no user menu — the legal pages and login are
 * public, and an Arabic reader has no other way to reach the Arabic text.
 *
 * Writes the same cookie the user menu writes, then refreshes so the server
 * re-renders with the new dictionary and `dir`.
 */
export function LocaleToggle({
  locale,
  className,
}: {
  locale: Locale;
  className?: string;
}) {
  const { dict } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    if (next === locale) return;
    startTransition(async () => {
      await setLocale(next);
      router.refresh();
    });
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-0.5",
        className,
      )}
      role="group"
      aria-label={dict.nav.language}
    >
      <Languages
        className="ms-2 me-1 h-3.5 w-3.5 text-muted-foreground"
        aria-hidden="true"
      />
      {OPTIONS.map(({ value, key }) => {
        const active = value === locale;
        return (
          <button
            key={value}
            type="button"
            onClick={() => choose(value)}
            disabled={pending}
            aria-pressed={active}
            lang={value}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:opacity-60",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {dict.nav[key]}
          </button>
        );
      })}
    </div>
  );
}
