import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { getLocale } from "@/lib/locale";
import { dirFor } from "@/i18n/config";
import { AppProviders } from "@/components/providers/app-providers";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "RedFlag AI — Read the fine print, instantly.",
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
  return (
    <html lang={locale} dir={dirFor(locale)} suppressHydrationWarning>
      <body className={`${inter.variable} font-sans`}>
        <AppProviders locale={locale}>{children}</AppProviders>
      </body>
    </html>
  );
}
