// Pure helpers for sharing a scan result. Deliberately free of any DOM or
// browser APIs so they stay unit-testable and reusable on the server.

/** Which social target a share link points at. */
export type SocialKey = "x" | "whatsapp" | "linkedin";

export interface SocialShareLink {
  key: SocialKey;
  /** Absolute URL that opens the target's prefilled share dialog. */
  href: string;
}

/** Absolute URL of the public, read-only view of a scan. */
export function scanShareUrl(origin: string, scanId: string): string {
  return `${origin.replace(/\/$/, "")}/scan/${scanId}`;
}

/** Absolute URL of the downloadable PNG card for a scan. */
export function scanImageUrl(origin: string, scanId: string): string {
  return `${scanShareUrl(origin, scanId)}/image`;
}

/**
 * Filename for the downloaded card. Anything outside `[a-z0-9.-]` collapses to
 * a single dash so the name stays safe on every filesystem — Windows rejects
 * `:` and `?`, and a bare domain can carry Unicode after punycode decoding.
 */
export function scanImageFilename(domain: string, score: number): string {
  const slug =
    domain
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "scan";
  return `redflag-${slug}-${score}.png`;
}

/**
 * Prefilled share links for the social targets we expose. `text` should
 * already be localized; `url` is the public scan link. X and LinkedIn take
 * the URL as its own parameter; WhatsApp has a single free-text field, so the
 * URL is appended to the message.
 */
export function socialShareLinks(url: string, text: string): SocialShareLink[] {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return [
    { key: "x", href: `https://twitter.com/intent/tweet?text=${t}&url=${u}` },
    {
      key: "whatsapp",
      href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
    },
    {
      key: "linkedin",
      href: `https://www.linkedin.com/sharing/share-offering/?url=${u}`,
    },
  ];
}
