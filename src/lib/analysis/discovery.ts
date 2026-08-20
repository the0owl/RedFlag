import * as cheerio from "cheerio";
import { fetchLinks, searchWeb, type PageLink } from "./extract";
import { pickLegalUrl, type AiConfig } from "./ai";
import { KNOWN_LEGAL_URLS } from "./known-sites";

const USER_AGENT =
  "Mozilla/5.0 (compatible; RedFlagAI/1.0; +https://redflag.ai/bot)";

const PROBE_TIMEOUT_MS = 8000;
const STATIC_TIMEOUT_MS = 12000;

// Link cues in English and Arabic for terms / privacy / legal documents.
const KEYWORDS = [
  "terms of service",
  "terms and conditions",
  "terms & conditions",
  "terms of use",
  "terms",
  "tos",
  "privacy policy",
  "privacy",
  "legal",
  "eula",
  "user agreement",
  "agreement",
  "cookie policy",
  "cookies",
  "conditions",
  // Arabic
  "شروط الخدمة",
  "الشروط والأحكام",
  "الشروط",
  "شروط",
  "الأحكام",
  "سياسة الخصوصية",
  "الخصوصية",
  "خصوصية",
  "قانوني",
  "اتفاقية",
  "سياسة ملفات تعريف الارتباط",
];

// Well-known locations to probe directly before falling back to link scraping.
// Ordered cheapest-guess-first; every one is fetched in parallel, so this list
// stays bounded. Shapes are drawn from real sites (/t/terms is YouTube's,
// /legal/terms-of-service is TikTok's).
const COMMON_PATHS = [
  "/terms",
  "/terms-of-service",
  "/terms-of-use",
  "/terms-and-conditions",
  "/tos",
  "/legal",
  "/legal/terms",
  "/legal/terms-of-service",
  "/legal/terms-of-use",
  "/legal/user-agreement",
  "/legal/end-user-agreement",
  "/policies/terms",
  "/policies/terms-of-use",
  "/t/terms",
  "/privacy",
  "/privacy-policy",
  "/legal/privacy-policy",
  "/policies",
  "/cookie-policy",
];

export type DiscoveryRung =
  | "direct"
  | "known-site"
  | "common-path"
  | "jina-links"
  | "static"
  | "llm-pick"
  | "web-search";

export interface DiscoveryResult {
  /** Normalized best legal-doc URL — the cache key (canonical_url). */
  canonicalUrl: string;
  /** Which ladder rung resolved it (diagnostics / logging). */
  rung: DiscoveryRung;
  /** Full ranked candidate list, best first. */
  candidates: string[];
}

/** Normalize loose user input into a fully-qualified URL, or null if invalid. */
export function normalizeUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** True when a URL path itself already points at a legal document. */
export function looksLikeLegalDoc(url: string): boolean {
  return /(terms|tos|privacy|legal|eula|policy|policies|agreement|conditions|cookie|شروط|الأحكام|خصوصي|قانوني|اتفاقية|سياسة)/i.test(
    url,
  );
}

/**
 * Path segment of a URL, without query string or hash. Falls back to stripping
 * `?`/`#` by hand when the URL won't parse.
 */
function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname;
  } catch {
    return url.split(/[?#]/)[0];
  }
}

/**
 * True when a URL's *path* looks like an error page. Critical for probing:
 * tiktok.com/terms answers HTTP 200 but lands on /404?fromUrl=/terms, which the
 * naive whole-URL keyword test accepts (the word "terms" survives in the query
 * string). Judging the path alone exposes it as an error page.
 */
export function isErrorPagePath(url: string): boolean {
  const path = pathOf(url).toLowerCase();
  return /(^|\/)(404|403|500|error|errors|not[-_]?found|page[-_]?not[-_]?found|oops)(\/|\.|$)/.test(
    path,
  );
}

/**
 * True when a URL is a plausible legal-document target: its path carries a legal
 * cue and it isn't an error page. Unlike looksLikeLegalDoc this ignores the
 * query string, so a redirect to /404?fromUrl=/terms no longer passes.
 */
export function looksLikeLegalTarget(url: string): boolean {
  return looksLikeLegalDoc(pathOf(url)) && !isErrorPagePath(url);
}

/**
 * Naive registrable domain (eTLD+1): the last two labels of the host, `www.`
 * stripped. Multi-part TLDs like `co.uk` collapse to two labels — acceptable
 * because callers only ever use this to *narrow* results. Null if unparseable.
 */
export function registrableDomain(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    const parts = host.split(".");
    return parts.length <= 2 ? host : parts.slice(-2).join(".");
  } catch {
    return null;
  }
}

/**
 * True when two URLs share a registrable domain. Guards the web-search fallback
 * from wandering onto a different company's site.
 */
export function sameRegistrableDomain(a: string, b: string): boolean {
  const ra = registrableDomain(a);
  return ra !== null && ra === registrableDomain(b);
}

/**
 * Curated ToS URL for a site from the in-repo file only, or null. Keyed on the
 * registrable domain, so any subdomain or path of a known site resolves
 * (m.facebook.com and facebook.com/watch both hit the facebook.com entry).
 *
 * This ignores the admin registry. Callers that want the full resolution order
 * should pass `lookupRegistry` to {@link discoverLegalDoc} instead.
 */
export function lookupKnownLegalUrl(url: string): string | null {
  const domain = registrableDomain(url);
  return (domain && KNOWN_LEGAL_URLS[domain]) || null;
}

/** Keyword score for a candidate's combined anchor-text + URL haystack. */
export function scoreCandidate(haystack: string): number {
  let score = 0;
  for (const kw of KEYWORDS) {
    if (haystack.includes(kw)) score += 1;
  }
  // Terms is the product's primary target, so it edges out privacy on ties.
  if (/terms|شروط|الأحكام/i.test(haystack)) score += 4;
  if (/privacy|خصوصي/i.test(haystack)) score += 3;
  if (/legal|قانوني/i.test(haystack)) score += 1;
  return score;
}

/**
 * Rank raw link candidates into a deterministic, de-duplicated URL list.
 * Total order: score descending, then URL ascending — so the same input always
 * resolves to the same winner regardless of source iteration order.
 */
export function rankCandidates(candidates: PageLink[]): string[] {
  const scored = new Map<string, number>();
  for (const { url, text } of candidates) {
    if (!/^https?:\/\//i.test(url)) continue;
    let decoded = url;
    try {
      decoded = decodeURIComponent(url);
    } catch {
      // keep raw url if it isn't valid percent-encoding
    }
    const haystack = `${(text || "").toLowerCase().replace(/\s+/g, " ").trim()} ${decoded.toLowerCase()}`;
    const score = scoreCandidate(haystack);
    if (score > 0) scored.set(url, Math.max(scored.get(url) ?? 0, score));
  }

  return [...scored.entries()]
    .sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([url]) => url);
}

// --- ladder rungs ------------------------------------------------------------

// Rung 3: GET each well-known path in parallel; keep 200s whose final URL still
// looks like a legal doc *by path* and isn't an error page. Judging the path
// (not the whole URL) is what rejects soft-404s like /404?fromUrl=/terms, which
// return HTTP 200 and smuggle the keyword through the query string.
async function probeCommonPaths(origin: string): Promise<PageLink[]> {
  const results = await Promise.all(
    COMMON_PATHS.map(async (path): Promise<PageLink | null> => {
      const url = `${origin}${path}`;
      try {
        const res = await fetch(url, {
          headers: { "user-agent": USER_AGENT, accept: "text/html" },
          redirect: "follow",
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        const finalUrl = res.url || url;
        // We only need status + final URL, not the body.
        res.body?.cancel().catch(() => {});
        if (!res.ok || !looksLikeLegalTarget(finalUrl)) return null;
        return { url: finalUrl, text: path };
      } catch {
        return null;
      }
    }),
  );
  return results.filter((r): r is PageLink => r !== null);
}

// Rung 4: cheap static fetch + Cheerio over the raw HTML (no JS rendering).
async function linksFromStaticHtml(baseUrl: string): Promise<PageLink[]> {
  let html: string;
  try {
    const res = await fetch(baseUrl, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(STATIC_TIMEOUT_MS),
    });
    if (!res.ok) return [];
    html = await res.text();
  } catch {
    return [];
  }

  const $ = cheerio.load(html);
  const out: PageLink[] = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
    let abs: string;
    try {
      abs = new URL(href, baseUrl).toString();
    } catch {
      return;
    }
    if (!/^https?:\/\//i.test(abs)) return;
    out.push({ url: abs, text: $(el).text() || "" });
  });
  return out;
}

/** Options for {@link discoverLegalDoc}. */
export interface DiscoverOptions {
  /**
   * Live AI provider. When present, an LLM picks the best legal link from the
   * scraped set (and from search results) — catching links that keyword scoring
   * misses (opaque URLs, localized labels). Null → heuristic ranking only.
   */
  ai?: AiConfig | null;
  /**
   * Admin-managed registry lookup, keyed by registrable domain. Injected rather
   * than imported so this module stays free of database and Next.js imports and
   * remains unit-testable. Consulted before the curated file, so an admin can
   * override a stale curated URL; a null result or a thrown error falls back to
   * the file.
   */
  lookupRegistry?: (domain: string) => Promise<string | null>;
}

/**
 * The best curated ToS URL for a site: the admin registry first, then the
 * in-repo file. A registry failure is logged and ignored rather than aborting
 * the scan — the file and the live ladder below can still resolve the site.
 */
async function resolveCuratedUrl(
  url: string,
  lookupRegistry: DiscoverOptions["lookupRegistry"],
): Promise<string | null> {
  const domain = registrableDomain(url);
  if (!domain) return null;
  if (lookupRegistry) {
    try {
      const hit = await lookupRegistry(domain);
      if (hit) return hit;
    } catch (err) {
      console.error("[discovery] registry lookup failed:", errMsg(err));
    }
  }
  return KNOWN_LEGAL_URLS[domain] ?? null;
}

/**
 * Resolve loose input to the best legal-document URL via a layered ladder:
 *   1. Direct        — input already points at a legal doc (error pages rejected).
 *   2. Known site    — curated ToS URL for this domain: the admin registry
 *        (opts.lookupRegistry) first, then ./known-sites. The only rung that can
 *        resolve un-guessable URLs like reddit.com ->
 *        redditinc.com/policies/user-agreement.
 *   3. Common-path   — probe well-known /terms, /legal/terms-of-service, … paths.
 *   4. Homepage links — scrape once (Jina-rendered, static Cheerio fallback), then:
 *        4a. LLM picker over the FULL link set (when `ai` is provided),
 *        4b. heuristic keyword ranking as the fallback.
 *   5. Web search    — query Jina Search for the site's legal page and keep a
 *        same-domain, legal-looking result (last resort for sites that don't
 *        link their policies on the homepage).
 * Stops at the first rung that yields a URL. Returns null if none do.
 *
 * `candidates` is ordered best-first and may hold several URLs: the caller
 * fetches them in turn and keeps the first whose *content* validates, so a
 * plausible-but-dead URL costs a retry instead of a wrong analysis.
 */
export async function discoverLegalDoc(
  input: string,
  opts: DiscoverOptions = {},
): Promise<DiscoveryResult | null> {
  const normalized = normalizeUrl(input);
  if (!normalized) return null;
  const ai = opts.ai ?? null;
  const known = await resolveCuratedUrl(normalized, opts.lookupRegistry);

  // Rung 1 — direct. An explicitly pasted legal URL wins, but we keep the
  // curated URL (if any) as a backup candidate in case that page is dead.
  if (looksLikeLegalTarget(normalized)) {
    const candidates = [normalized];
    if (known && known !== normalized) candidates.push(known);
    return { canonicalUrl: normalized, rung: "direct", candidates };
  }

  // Rung 2 — curated registry (admin rows first, then the in-repo file): exact,
  // instant, and the only thing that finds ToS pages on foreign domains or
  // behind opaque paths.
  if (known) {
    return { canonicalUrl: known, rung: "known-site", candidates: [known] };
  }

  const origin = new URL(normalized).origin;

  // Rung 3 — common-path probe.
  const probed = rankCandidates(await probeCommonPaths(origin));
  if (probed.length) {
    return { canonicalUrl: probed[0], rung: "common-path", candidates: probed };
  }

  // Rung 4 — scrape homepage links once (Jina-rendered first, static fallback).
  let links: PageLink[] = [];
  let linkRung: DiscoveryRung = "jina-links";
  try {
    links = await fetchLinks(normalized);
  } catch (err) {
    console.error("[discovery] jina links failed:", errMsg(err));
  }
  if (links.length === 0) {
    links = await linksFromStaticHtml(normalized);
    linkRung = "static";
  }

  if (links.length) {
    // Rung 4a — let the model pick from the full set (incl. non-keyword links).
    if (ai) {
      try {
        const picked = await pickLegalUrl(ai, links);
        if (picked) {
          const rest = rankCandidates(links).filter((u) => u !== picked);
          return {
            canonicalUrl: picked,
            rung: "llm-pick",
            candidates: [picked, ...rest],
          };
        }
      } catch (err) {
        console.error("[discovery] llm picker failed:", errMsg(err));
      }
    }
    // Rung 4b — heuristic keyword ranking.
    const ranked = rankCandidates(links);
    if (ranked.length) {
      return { canonicalUrl: ranked[0], rung: linkRung, candidates: ranked };
    }
  }

  // Rung 5 — web-search fallback (for sites that don't link policies at all).
  try {
    const domain = new URL(normalized).hostname.replace(/^www\./, "");
    const results = await searchWeb(
      `${domain} terms of service privacy policy`,
    );
    const onSite = results.filter(
      (r) =>
        looksLikeLegalTarget(r.url) && sameRegistrableDomain(r.url, normalized),
    );
    if (onSite.length) {
      let best: string | null = null;
      if (ai) {
        try {
          best = await pickLegalUrl(ai, onSite);
        } catch (err) {
          console.error("[discovery] llm picker (search) failed:", errMsg(err));
        }
      }
      const ranked = rankCandidates(onSite);
      best = best ?? ranked[0] ?? onSite[0].url;
      const rest = ranked.filter((u) => u !== best);
      return {
        canonicalUrl: best,
        rung: "web-search",
        candidates: [best, ...rest],
      };
    }
  } catch (err) {
    console.error("[discovery] web search failed:", errMsg(err));
  }

  return null;
}

/**
 * Backward-compatible helper: ranked legal-link candidates from a site's static
 * HTML. Retained for callers that only want the static rung.
 */
export async function discoverLegalUrls(baseUrl: string): Promise<string[]> {
  return rankCandidates(await linksFromStaticHtml(baseUrl)).slice(0, 5);
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
