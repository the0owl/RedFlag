/**
 * Curated registry of Terms-of-Service URLs for high-traffic sites.
 *
 * Why this exists: real ToS URLs are un-guessable by heuristic. They live on
 * foreign subdomains (policies.google.com, legal.yahoo.com, docs.github.com),
 * on entirely different registrable domains (reddit.com -> redditinc.com), and
 * behind opaque paths with no legal keyword at all
 * (amazon.com/gp/help/customer/display.html?nodeId=…). Worse, many sites answer
 * a wrong guess with HTTP 200 plus an error body — tiktok.com/terms redirects to
 * /404?fromUrl=/terms — so probing can't even tell success from failure.
 *
 * Every URL below was verified to resolve (following redirects) and to serve
 * real legal prose. Entries are keyed by *registrable domain*, lowercase, with
 * no `www.` — see registrableDomain() in ./discovery. Values may redirect; the
 * fetcher follows them (twitch.tv/p/en/legal/… -> legal.twitch.com/…).
 *
 * This is a fast path, not a source of truth: the engine still validates the
 * fetched text (see ./validate), so a stale entry degrades to the live discovery
 * ladder instead of producing a wrong analysis. To add a site, map its
 * registrable domain to its ToS URL — no other wiring needed.
 */
export const KNOWN_LEGAL_URLS: Record<string, string> = {
  "google.com": "https://policies.google.com/terms",
  "youtube.com": "https://www.youtube.com/t/terms",
  "facebook.com": "https://www.facebook.com/legal/terms",
  "x.com": "https://x.com/en/tos",
  "twitter.com": "https://x.com/en/tos",
  "instagram.com": "https://help.instagram.com/581066165581870",
  "wikipedia.org": "https://foundation.wikimedia.org/wiki/Terms_of_Use",
  "amazon.com":
    "https://www.amazon.com/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQXXM",
  "apple.com": "https://www.apple.com/legal/internet-services/terms/site.html",
  "microsoft.com": "https://www.microsoft.com/en-us/legal/terms-of-use",
  "linkedin.com": "https://www.linkedin.com/legal/user-agreement",
  "reddit.com": "https://www.redditinc.com/policies/user-agreement",
  "netflix.com": "https://help.netflix.com/legal/termsofuse",
  "tiktok.com": "https://www.tiktok.com/legal/terms-of-service",
  "yahoo.com": "https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html",
  "whatsapp.com": "https://www.whatsapp.com/legal/terms-of-service",
  "pinterest.com": "https://policy.pinterest.com/en/terms-of-service",
  "twitch.tv": "https://www.twitch.tv/p/en/legal/terms-of-service",
  "zoom.us": "https://explore.zoom.us/en/terms",
  "github.com":
    "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service",
  "openai.com": "https://openai.com/policies/terms-of-use",
  // /us/legal/terms/ answers 200 with a "This page got tripped up" error body;
  // the real agreement is here.
  "spotify.com": "https://www.spotify.com/legal/end-user-agreement/",
};
