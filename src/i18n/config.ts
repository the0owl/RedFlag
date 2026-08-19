import type { Locale } from "@/lib/types";

export const locales: Locale[] = ["en", "ar"];
export const defaultLocale: Locale = "en";
export const LOCALE_COOKIE = "redflag_locale";

export function isRtl(locale: Locale): boolean {
  return locale === "ar";
}

export function dirFor(locale: Locale): "ltr" | "rtl" {
  return isRtl(locale) ? "rtl" : "ltr";
}

export function normalizeLocale(value: string | undefined | null): Locale {
  return value === "ar" ? "ar" : "en";
}
