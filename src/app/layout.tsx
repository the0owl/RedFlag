import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { getLocale } from "@/lib/locale";
import { dirFor } from "@/i18n/config";
import { AppProviders } from "@/components/providers/app-providers";

// Formal, modern, highly legible Arabic face; covers Latin and Arabic-Indic digits.
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ItsFlag AI · Read the fine print, instantly.",
  description:
    "Analyze any Terms of Service or Privacy Policy to detect legal, financial, and privacy traps.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  ),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = getLocale();
  const isArabic = locale === "ar";
  return (
    <html lang={locale} dir={dirFor(locale)} suppressHydrationWarning>
      <body
        className={`${GeistSans.variable} ${GeistMono.variable} ${plexArabic.variable} font-sans`}
        // `--font-sans` is the single token every `font-sans` consumer reads.
        // Latin pages point it at Geist; Arabic pages re-point it at the Arabic
        // face, so the whole app switches typeface with no other changes.
        // Geist Mono stays on both, since it only ever renders digits, domains
        // and Latin labels.
        style={
          {
            "--font-sans": isArabic
              ? "var(--font-arabic)"
              : "var(--font-geist-sans)",
            "--font-mono": "var(--font-geist-mono)",
          } as React.CSSProperties
        }
      >
        <AppProviders locale={locale}>{children}</AppProviders>
      </body>
    </html>
  );
}
