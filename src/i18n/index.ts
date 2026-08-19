import type { Locale } from "@/lib/types";
import { en, type Dictionary } from "./dictionaries/en";
import { ar } from "./dictionaries/ar";

export type { Dictionary };

const dictionaries: Record<Locale, Dictionary> = { en, ar };

/** Return the dictionary for a locale (defaults to English). */
export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? en;
}

/** Replace {key} placeholders in a template string. */
export function interpolate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    k in vars ? String(vars[k]) : `{${k}}`,
  );
}
