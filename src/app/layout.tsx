import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import "./globals.css";
import { getLocale } from "@/lib/locale";
import { dirFor } from "@/i18n/config";
import { AppProviders } from "@/components/providers/app-providers";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

// Formal, modern, highly legible Arabic face; covers Latin and Arabic-Indic digits.
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ItsFlag AI — Read the fine print, instantly.",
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
        className={`${inter.variable} ${plexArabic.variable} font-sans`}
        // Arabic pages re-point the shared --font-sans token at the Arabic face,
        // so every existing `font-sans` consumer switches with no other changes.
        // Inline style must win over the Inter variable class on the same element.
        style={
          isArabic
            ? ({
                "--font-sans": "var(--font-arabic)",
                fontFeatureSettings: "normal",
              } as React.CSSProperties)
            : undefined
        }
      >
        <AppProviders locale={locale}>{children}</AppProviders>
      </body>
    </html>
  );
}
