// extension/lib/errors.js
/**
 * What a failed scan means — in one place, because two parts of the extension
 * have to agree about it: the popup explains the failure, and the service worker
 * marks the icon and sends the notification for a scan the popup never saw.
 *
 * /api/analyze names its failures precisely, and everything except noCredits and
 * unauthenticated used to reach the user as "Scan failed. Try again." — which for
 * a site that simply has no Terms page is wrong twice over: it blames the scan,
 * and it invites a retry that can only fail the same way. The wording follows the
 * website's own dict.errors, cut to popup width, with its "Manual Input" remedy
 * pointed at the website, where that form lives.
 */

// Two markers, one distinction: "—" is a site with nothing to score, "!" is a
// scan that went wrong. Neither can be read as "…" (working), "?" (a scan on
// offer), or a score.
const NONE = "—";
const BROKE = "!";
// Where the site's own Terms URL / paste-the-text form lives.
const BY_URL = { label: "Scan a page by URL", path: "/" };

export const FAILURES = {
  noDocsFound: {
    badge: NONE,
    title: "No terms page found",
    detail:
      "We couldn't find a Terms or Privacy page on this site. If you know where it is, paste the link on itsflag.com.",
    link: BY_URL,
  },
  notLegalDoc: {
    badge: NONE,
    title: "Not a terms document",
    detail:
      "The page we reached isn't a Terms document, so there was nothing to score. Paste the exact Terms URL on itsflag.com.",
    link: BY_URL,
  },
  siteBlocked: {
    badge: BROKE,
    title: "This site blocks us",
    detail:
      "Bot protection wouldn't show us its pages, so we couldn't find the Terms. Open them yourself and paste the link on itsflag.com.",
    link: BY_URL,
  },
  readerFailed: {
    badge: BROKE,
    title: "Couldn't read the terms",
    detail:
      "We found this site's legal page but couldn't read it — it may be blocking automated access.",
    link: BY_URL,
  },
  noCredits: {
    badge: BROKE,
    title: "Out of scan credits",
    detail: "You're out of scan credits. Pro scans without a limit.",
    link: { label: "Upgrade to Pro", path: "/profile" },
  },
  unauthenticated: {
    badge: BROKE,
    title: "Session expired",
    detail: "Sign in again on itsflag.com, then reopen this popup.",
    link: { label: "Sign in again", path: "/login" },
  },
  aiUnavailable: {
    badge: BROKE,
    title: "Analysis unavailable",
    detail: "The analysis service is busy. Try again in a moment.",
  },
  invalidUrl: {
    badge: BROKE,
    title: "Can't scan this address",
    detail: "This isn't an address we can scan.",
  },
};

const SCAN_FAILED = {
  badge: BROKE,
  title: "Scan failed",
  detail: "Something went wrong on our side. Try again.",
};

/**
 * The failure behind an error, matched the way it arrives: as a message string.
 * An unrecognised one is still a failure with a way out, so the popup is never
 * left with nothing to say.
 */
export function failureFor(error) {
  const text = String(error ?? "");
  const code = Object.keys(FAILURES).find((k) => text.includes(k));
  return code ? { code, ...FAILURES[code] } : { code: "scanFailed", ...SCAN_FAILED };
}

/**
 * Failures that are a property of the site rather than of this attempt, and so
 * are worth remembering: a site with no terms today has none in an hour either.
 * A dropped connection or a busy model says nothing about the site and must not
 * be cached, or one bad moment would silence auto scan there for a day.
 */
export const REMEMBERED = ["noDocsFound", "notLegalDoc"];
export const isRemembered = (code) => REMEMBERED.includes(code);
