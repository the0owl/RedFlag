import { riskLevelFromScore } from "@/lib/types";

/**
 * Canvas render tokens, mirrored from src/app/globals.css by way of
 * brand/colors/palette.json. tokens.test.ts asserts the two agree, so this file
 * cannot silently drift from the shipping palette.
 *
 * Note that `high` and `brand` are the same red in each cut. That is the whole
 * brand rule — red is the mark AND the high-severity finding, and nothing else.
 */
export type Cut = "dark" | "paper";

export interface CutTokens {
  bg: string;
  fg: string;
  muted: string;
  card: string;
  hairline: string;
  subtext: string;
  brand: string;
  low: string;
  medium: string;
  high: string;
}

export const CUTS: Record<Cut, CutTokens> = {
  paper: {
    bg: "#FCFCFD",
    fg: "#171A21",
    muted: "#F0F2F4",
    card: "#FFFFFF",
    hairline: "#DFE2E7",
    subtext: "#616875",
    brand: "#C32228",
    low: "#207967",
    medium: "#BA6108",
    high: "#C32228",
  },
  dark: {
    bg: "#0F1115",
    fg: "#F3F5F6",
    muted: "#222630",
    card: "#151719",
    hairline: "#292C32",
    subtext: "#9CA3B0",
    brand: "#EA5358",
    low: "#38B296",
    medium: "#F69323",
    high: "#EA5358",
  },
};

/** Controls 8, surfaces 10, chips are drawn as full pills. */
export const RADIUS = { control: 8, surface: 10 } as const;

/** Band colour for a score, using the shared thresholds — never re-stated. */
export function bandColor(score: number, cut: Cut): string {
  const level = riskLevelFromScore(score);
  return CUTS[cut][level];
}

/**
 * Canvas font strings. One sans token that swaps by locale, exactly as
 * --font-sans does in the app; mono is Geist Mono in both locales because it
 * only ever renders digits, domains and codes.
 */
export function fontSans(
  weight: number,
  px: number,
  locale: "en" | "ar" = "en",
): string {
  const family =
    locale === "ar"
      ? '"IBM Plex Sans Arabic", sans-serif'
      : '"Geist Sans", Geist, sans-serif';
  return `${weight} ${px}px ${family}`;
}

export function fontMono(weight: number, px: number): string {
  return `${weight} ${px}px "Geist Mono", monospace`;
}

/** Headline tracking: the bigger the type, the tighter. Returns px of letter-spacing. */
export function headlineTracking(px: number): number {
  return -(px * (px >= 64 ? 0.035 : 0.02));
}
