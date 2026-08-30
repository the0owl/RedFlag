import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind class names, resolving conflicts intelligently. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Extract a clean, human-readable domain from a URL or bare host. */
export function prettyDomain(input: string): string {
  try {
    const url = new URL(input.includes("://") ? input : `https://${input}`);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return input.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  }
}

/**
 * Format an ISO timestamp for display in the given locale.
 *
 * Arabic uses the `-u-nu-latn` numbering extension, not plain `ar`: the brand
 * rule is Western digits in both locales, and `Intl` would otherwise render
 * Arabic-Indic digits (٢٠٢٦) for the day and year. Month names stay Arabic —
 * those are words, and words are translated. Only the numbers are pinned.
 */
export function formatDate(iso: string, locale: string = "en"): string {
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
