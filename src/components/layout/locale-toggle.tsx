"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useI18n } from "@/components/providers/i18n-provider";
import { setLocale } from "@/lib/locale-actions";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The visible label is the ISO code, not the language name. Two reasons: it is
 * the same two characters in either dictionary, so the control never changes
 * width when the page flips language and never has to render Arabic script
 * inside an English header; and at header scale "English / العربية" was wide
 * enough to push the sign-in actions around on small screens.
 *
 * The full language name still reaches assistive tech through `aria-label`, so
 * nothing is lost — a screen reader announces "English", not "E N".
 */
const OPTIONS: { value: Locale; code: string; key: "english" | "arabic" }[] = [
  { value: "en", code: "EN", key: "english" },
  { value: "ar", code: "AR", key: "arabic" },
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
        "inline-flex h-7 items-center rounded-md border border-border bg-card p-0.5",
        className,
      )}
      role="group"
      aria-label={dict.nav.language}
    >
      {OPTIONS.map(({ value, code, key }) => {
        const active = value === locale;
        return (
          <button
            key={value}
            type="button"
            onClick={() => choose(value)}
            disabled={pending}
            aria-pressed={active}
            aria-label={dict.nav[key]}
            title={dict.nav[key]}
            className={cn(
              "inline-flex h-6 items-center justify-center rounded px-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:opacity-60",
              active
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}
