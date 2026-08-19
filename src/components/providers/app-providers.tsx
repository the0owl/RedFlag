"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "./theme-provider";
import { I18nProvider } from "./i18n-provider";
import { Toaster } from "@/components/ui/sonner";
import type { Locale } from "@/lib/types";

/** All client-side providers, mounted once in the root layout. */
export function AppProviders({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <I18nProvider locale={locale}>
        {children}
        <Toaster position="top-center" richColors={false} />
      </I18nProvider>
    </ThemeProvider>
  );
}
