import { cookies } from "next/headers";
import { LOCALE_COOKIE, normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import type { Locale } from "@/lib/types";

/** Read the active locale from the cookie (server components). */
export function getLocale(): Locale {
  const value = cookies().get(LOCALE_COOKIE)?.value;
  return normalizeLocale(value);
}

/** Convenience: the active locale plus its dictionary. */
export function getServerI18n() {
  const locale = getLocale();
  return { locale, dict: getDictionary(locale) };
}
