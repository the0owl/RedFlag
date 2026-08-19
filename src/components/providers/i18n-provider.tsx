"use client";

import { createContext, useContext, type ReactNode } from "react";
import { en } from "@/i18n/dictionaries/en";
import { ar } from "@/i18n/dictionaries/ar";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { Locale } from "@/lib/types";
import { dirFor } from "@/i18n/config";

const dictionaries: Record<Locale, Dictionary> = { en, ar };

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  dict: Dictionary;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const dict = dictionaries[locale] ?? en;
  const value: I18nContextValue = { locale, dir: dirFor(locale), dict };
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Access the active locale, direction, and dictionary in client components. */
export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within an I18nProvider");
  return ctx;
}
