import * as cheerio from "cheerio";
import { parse as parseHost } from "tldts";
import { fetchLinks, searchWeb, type PageLink } from "./extract";
import { pickLegalUrl, type AiConfig } from "./ai";
import { KNOWN_LEGAL_URLS } from "./known-sites";
import { hasLegalCue, safeDecode, scoreLegalCues } from "./lexicon";
import { safeFetch } from "./net-guard";

/** How the scanner identifies itself to sites it fetches. Exported so
 * maintenance scripts (scripts/verify-registry.ts) can't drift from it. */
export const USER_AGENT =
  "Mozilla/5.0 (compatible; ItsFlagAI/1.0; +https://itsflag.com/bot)";

const PROBE_TIMEOUT_MS = 8000;
const STATIC_TIMEOUT_MS = 12000;

// Well-known locations to probe directly before falling back to link scraping.
// Ordered cheapest-guess-first; every one is fetched in parallel, so this list
// stays bounded. Shapes are drawn from real sites (/t/terms is YouTube's,
// /legal/terms-of-service is TikTok's). Non-English slugs are included because
// localized sites rarely mirror the English paths: hosting.com.tr publishes at
// /sozlesmeler/gizlilik, a German host at /datenschutz, a French one at /cgu.
const COMMON_PATHS = [
  // English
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
  // Turkish
  "/gizlilik",
  "/gizlilik-politikasi",
  "/kullanim-kosullari",
  "/sozlesmeler",
  "/sozlesmeler/gizlilik",
  "/kvkk",
  // German
  "/datenschutz",
  "/datenschutzerklaerung",
  "/agb",
  "/nutzungsbedingungen",
  "/impressum",
  // French
  "/cgu",
  "/cgv",
  "/mentions-legales",
  "/politique-de-confidentialite",
  "/confidentialite",
  // Spanish / Portuguese
  "/terminos",
  "/terminos-y-condiciones",
  "/aviso-legal",
  "/politica-de-privacidad",
  "/privacidad",
  "/termos",
  "/termos-de-uso",
  "/politica-de-privacidade",
  "/privacidade",
  // Italian / Dutch / Nordic
  "/termini",
  "/termini-e-condizioni",
  "/voorwaarden",
  "/algemene-voorwaarden",
  "/privacybeleid",
  "/villkor",
  "/integritetspolicy",
  "/personvern",
  "/kayttoehdot",
  "/tietosuoja",
  // Slavic / other European
  "/regulamin",
  "/polityka-prywatnosci",
  "/podminky",
  "/usloviya",
  "/politika-konfidencialnosti",
  "/termeni-si-conditii",
  "/adatvedelem",
  // Asian
  "/syarat-dan-ketentuan",
  "/kebijakan-privasi",
  "/dieu-khoan",
  "/chinh-sach-bao-mat",
  "/terms-of-service-jp",
  "/privacy-policy-ja",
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
  /**
   * The rungs this result *skipped*, runnable on demand. Present only on rungs 1
   * and 2 — the two that answer from something we were told rather than
   * something we observed — and absent once the live ladder has run, which is
   * how a caller knows discovery is exhausted.
   *
   * Why it exists: a curated URL is a claim, and claims go stale. `known-sites`
   * has always documented rung 2 as "a fast path, not a source of truth… a stale
   * entry degrades to the live discovery ladder", but nothing implemented the
   * degrading: rung 2 returned its one URL and returned, so when the URL was
   * wrong the engine validated the error page, rejected it, and had nothing left
   * to try. A scan of adobe.com failed exactly that way against a registry row
   * of `https://www.adobe.com/terms` (HTTP 404) while the probe rung would have
   * found /legal/terms in under two seconds.
   *
   * Lazy rather than eager because the fast path has to stay fast: a correct row
   * must not pay for probes it will never look at. Resolves to null when the
   * ladder finds nothing either, and rejects with {@link SiteBlockedError} when
   * the site answered with a bot wall.
   */
  continue?: () => Promise<DiscoveryResult | null>;
}

/**
 * Thrown when every rung failed *and* the site answered with a bot wall rather
 * than its own pages — a Cloudflare-style challenge, a WAF 403, a rate-limit.
 *
 * Distinguished from "no documents found" because the two need opposite
 * responses: the first means the site refused to show itself to us and nothing
 * about it is knowable yet, the second means we read the site and it has no
 * policies. Telling the user "no documents found" for a walled site is a lie
 * about a site we never saw.
 */
export class SiteBlockedError extends Error {
  constructor(url: string) {
    super(`site blocked by bot protection: ${url}`);
    this.name = "SiteBlockedError";
  }
}

/** Normalize loose user input into a fully-qualified URL, or null if invalid. */
export function normalizeUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (!url.hostname.includes(".")) return null;
    // Drop any userinfo. `https://itsflag.com@evil.com/` reads as our own site
    // to a human but resolves to evil.com, and nothing downstream — the registry
    // key, the cache key, the scan record — wants credentials in it anyway.
    url.username = "";
    url.password = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** True when a URL path itself already points at a legal document. */
export function looksLikeLegalDoc(url: string): boolean {
  return hasLegalCue(url);
}

/**
 * Path segment of a URL, without query string or hash, percent-decoded so
 * non-Latin slugs survive. `new URL().pathname` re-encodes them, which is how
 * /شروط-الخدمة and /gizlilik-politikası used to slip past the cue check.
 */
function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return safeDecode(u.pathname);
  } catch {
    return safeDecode(url.split(/[?#]/)[0]);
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
 * Registrable domain (eTLD+1) via the Public Suffix List, `www.` stripped.
 *
 * This must be exact, not approximate, because it is the *key* of the shared
 * `site_registry` table. The previous "last two labels" shortcut collapsed every
 * multi-part suffix into a bucket shared by unrelated organizations —
 * `bbc.co.uk` and `attacker.co.uk` both keyed `co.uk`, so the first site scanned
 * under a suffix became the canonical ToS for every other site under it.
 *
 * `allowPrivateDomains` includes the PSL's private section, which is what keeps
 * `evil.github.io` and `x.vercel.app` in their own buckets rather than letting
 * one free subdomain claim `github.io` for everybody.
 *
 * Null when there is no registrable domain to speak of: an IP literal, an
 * unknown or absent suffix, or a bare public suffix like `co.uk` itself.
 */
export function registrableDomain(url: string): string | null {
  try {
    const { hostname } = new URL(url);
    const parsed = parseHost(hostname, { allowPrivateDomains: true });
    return parsed.domain?.toLowerCase() ?? null;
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
 * Keep only the scraped links that live on the site's own registrable domain.
 *
 * This is the guard that stops a bot wall from being analyzed as the site. A
 * challenge page renders as a perfectly ordinary page, and Cloudflare's
 * interstitial links exactly one legal-looking URL: Cloudflare's *own* privacy
 * policy. It therefore scores as the single best candidate, fetches fine, and
 * validates as genuine legal text — so the scan reports Cloudflare's policy as
 * the site's with no error anywhere. Restricting candidates to the site's own
 * domain removes the whole class, whatever the vendor.
 *
 * Subdomains pass (legal pages often live on `legal.` or `www.`); a different
 * company's domain never does. Fail-closed when the site itself has no
 * registrable domain (an IP literal): with nothing to compare against, no link
 * can be shown to belong to it.
 *
 * A site whose policies genuinely live off-domain is resolved by rung 2 — the
 * curated file or an admin registry row — not by guessing here.
 */
export function sameSiteLinks(links: PageLink[], siteUrl: string): PageLink[] {
  const site = registrableDomain(siteUrl);
  if (!site) return [];
  return links.filter((l) => registrableDomain(l.url) === site);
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

/**
 * Keyword score for a candidate's combined anchor-text + URL haystack.
 * Delegates to the shared multilingual lexicon so link scoring and page-body
 * validation can never disagree about what counts as a legal cue.
 */
export function scoreCandidate(haystack: string): number {
  return scoreLegalCues(haystack);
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
    const haystack = `${(text || "").replace(/\s+/g, " ").trim()} ${safeDecode(url)}`;
    const score = scoreCandidate(haystack);
    if (score > 0) scored.set(url, Math.max(scored.get(url) ?? 0, score));
  }

  return [...scored.entries()]
    .sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([url]) => url);
}

// --- ladder rungs ------------------------------------------------------------

// How many paths to probe at once. COMMON_PATHS grew past 80 entries once
// localized slugs were added, and firing all of them simultaneously is both slow
// for us and indistinguishable from a scan from the site's side. Batching keeps
// concurrency civil, and the early exit means the overwhelmingly common case
// (an English-slugged site) still costs a single batch.
const PROBE_BATCH_SIZE = 12;

// Rung 3: GET well-known paths in bounded parallel batches; keep 200s whose
// final URL still looks like a legal doc *by path* and isn't an error page.
// Judging the path (not the whole URL) is what rejects soft-404s like
// /404?fromUrl=/terms, which return HTTP 200 and smuggle the keyword through the
// query string. Stops at the first batch that yields anything.
async function probeCommonPaths(origin: string): Promise<PageLink[]> {
  const probe = async (path: string): Promise<PageLink | null> => {
    const url = `${origin}${path}`;
    try {
      // safeFetch, not fetch: this is one of only two places the app server
      // opens a socket to a user-supplied host, so private and link-local
      // destinations are refused here and after every redirect hop.
      const res = await safeFetch(url, {
        headers: { "user-agent": USER_AGENT, accept: "text/html" },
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
  };

  for (let i = 0; i < COMMON_PATHS.length; i += PROBE_BATCH_SIZE) {
    const batch = COMMON_PATHS.slice(i, i + PROBE_BATCH_SIZE);
    const hits = (await Promise.all(batch.map(probe))).filter(
      (r): r is PageLink => r !== null,
    );
    if (hits.length) return hits;
  }
  return [];
}

/** A homepage scrape: the links found, and whether a bot wall answered instead. */
interface ScrapedLinks {
  links: PageLink[];
  blocked: boolean;
}

/**
 * Statuses a WAF or rate limiter returns in place of the page. This is the
 * static half of the bot-wall signal — the half that survives when the site
 * refuses us outright instead of serving a JS challenge.
 */
const WALL_STATUSES = new Set([403, 429, 503]);

// Rung 4: cheap static fetch + Cheerio over the raw HTML (no JS rendering).
async function linksFromStaticHtml(baseUrl: string): Promise<ScrapedLinks> {
  let html: string;
  try {
    const res = await safeFetch(baseUrl, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      signal: AbortSignal.timeout(STATIC_TIMEOUT_MS),
    });
    // The status is reported, not swallowed: it is what separates "this site has
    // no legal links" from "this site never showed us its links".
    if (!res.ok) return { links: [], blocked: WALL_STATUSES.has(res.status) };
    html = await res.text();
  } catch {
    return { links: [], blocked: false };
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
  return { links: out, blocked: false };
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
  /**
   * True when the caller states the input URL *is* the legal document — i.e. the
   * user pasted it into the manual "Terms/Privacy URL" field rather than typing a
   * site into the search bar.
   *
   * Without this, an explicit paste is only honoured when its path happens to
   * carry a cue the lexicon recognizes, so a localized URL like
   * hosting.com.tr/sozlesmeler/gizlilik was silently discarded and re-discovered
   * from the homepage. A deliberate paste should be tried first regardless of how
   * the site spells its slugs; content validation in the engine is what catches a
   * genuinely wrong URL.
   */
  trustInput?: boolean;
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
 *   1. Direct        — input already points at a legal doc (error pages rejected),
 *        or `opts.trustInput` says the caller pasted the document URL itself.
 *   2. Known site    — curated ToS URL for this domain: the admin registry
 *        (opts.lookupRegistry) first, then ./known-sites. The only rung that can
 *        resolve un-guessable URLs like reddit.com ->
 *        redditinc.com/policies/user-agreement.
 *   3. Common-path   — probe well-known /terms, /legal/terms-of-service, … paths.
 *   4. Homepage links — scrape once (Jina-rendered, static Cheerio fallback),
 *        drop everything off the site's own registrable domain, then:
 *        4a. LLM picker over the FULL surviving link set (when `ai` is provided),
 *        4b. heuristic keyword ranking as the fallback.
 *   5. Web search    — query Jina Search for the site's legal page and keep a
 *        same-domain, legal-looking result (last resort for sites that don't
 *        link their policies on the homepage).
 * Stops at the first rung that yields a URL. Returns null if none do — or throws
 * {@link SiteBlockedError} if none did *and* the site answered with a bot wall.
 *
 * `candidates` is ordered best-first and may hold several URLs: the caller
 * fetches them in turn and keeps the first whose *content* validates, so a
 * plausible-but-dead URL costs a retry instead of a wrong analysis.
 *
 * Rungs 1 and 2 answer from a claim rather than an observation, so they also
 * carry {@link DiscoveryResult.continue} — the skipped rungs, runnable on demand
 * when every candidate they offered failed validation. That is what makes a
 * stale curated row a wasted fetch instead of a failed scan.
 */
export async function discoverLegalDoc(
  input: string,
  opts: DiscoverOptions = {},
): Promise<DiscoveryResult | null> {
  const normalized = normalizeUrl(input);
  if (!normalized) return null;
  const known = await resolveCuratedUrl(normalized, opts.lookupRegistry);

  // Rung 1 — direct. An explicitly pasted legal URL wins, but we keep the
  // curated URL (if any) as a backup candidate in case that page is dead.
  // `trustInput` lets the manual URL field bypass the cue check entirely, so a
  // localized slug we don't recognize is still tried first.
  if (opts.trustInput === true || looksLikeLegalTarget(normalized)) {
    const candidates = [normalized];
    if (known && known !== normalized) candidates.push(known);
    return {
      canonicalUrl: normalized,
      rung: "direct",
      candidates,
      continue: () => liveLadder(normalized, opts, new Set(candidates)),
    };
  }

  // Rung 2 — curated registry (admin rows first, then the in-repo file): exact,
  // instant, and the only thing that finds ToS pages on foreign domains or
  // behind opaque paths.
  if (known) {
    return {
      canonicalUrl: known,
      rung: "known-site",
      candidates: [known],
      continue: () => liveLadder(normalized, opts, new Set([known])),
    };
  }

  return liveLadder(normalized, opts, NO_EXCLUSIONS);
}

/** Nothing has been tried yet — the whole ladder is fair game. */
const NO_EXCLUSIONS: ReadonlySet<string> = new Set<string>();

/**
 * Rungs 3–5, with URLs the caller has already ruled out removed from the result.
 *
 * The exclusion matters on a resumed scan: the engine calls this precisely
 * because the curated URL failed content validation, and offering it back as a
 * candidate would spend a second reader call proving the same thing twice.
 * Excluding every candidate leaves nothing to report, which is a null — the same
 * answer as a ladder that found nothing.
 */
async function liveLadder(
  normalized: string,
  opts: DiscoverOptions,
  exclude: ReadonlySet<string>,
): Promise<DiscoveryResult | null> {
  const found = await runLiveRungs(normalized, opts);
  if (!found) return null;
  const candidates = found.candidates.filter((url) => !exclude.has(url));
  if (candidates.length === 0) return null;
  return { canonicalUrl: candidates[0], rung: found.rung, candidates };
}

/**
 * The observed rungs: probe, scrape, search. No `continue` on what this returns
 * — by the time it answers there is nothing left to skip, and an absent
 * continuation is how the engine knows discovery is exhausted.
 */
async function runLiveRungs(
  normalized: string,
  opts: DiscoverOptions,
): Promise<DiscoveryResult | null> {
  const ai = opts.ai ?? null;
  const origin = new URL(normalized).origin;

  // Rung 3 — common-path probe.
  const probed = rankCandidates(await probeCommonPaths(origin));
  if (probed.length) {
    return { canonicalUrl: probed[0], rung: "common-path", candidates: probed };
  }

  // Rung 4 — scrape homepage links once (Jina-rendered first, static fallback).
  let links: PageLink[] = [];
  let linkRung: DiscoveryRung = "jina-links";
  // Sticky: set by any signal that the site answered with a wall instead of
  // itself. Only consulted if the whole ladder fails, since rung 5 can still
  // resolve a walled site from outside.
  let walled = false;
  try {
    const scraped = await fetchLinks(normalized);
    links = scraped.links;
    walled = scraped.blocked;
  } catch (err) {
    console.error("[discovery] jina links failed:", errMsg(err));
  }
  // Retry statically when the render gave us nothing *or* gave us a wall: a
  // JS-only challenge sometimes isn't there for a plain fetch, and the status
  // code is a second wall signal either way.
  if (links.length === 0 || walled) {
    const fallback = await linksFromStaticHtml(normalized);
    if (fallback.links.length) {
      links = fallback.links;
      linkRung = "static";
    }
    if (fallback.blocked) walled = true;
  }

  // Candidates are restricted to the site's own domain. A challenge page parses
  // as an ordinary page, and the one legal-looking link on Cloudflare's
  // interstitial is Cloudflare's own privacy policy — best-scoring, fetchable,
  // and valid legal text — so without this the scan silently analyzes Cloudflare
  // instead of the site. Rung 5 below has always filtered this way.
  const onSite = sameSiteLinks(links, normalized);
  if (onSite.length) {
    // Rung 4a — let the model pick from the full set (incl. non-keyword links).
    if (ai) {
      try {
        const picked = await pickLegalUrl(ai, onSite);
        if (picked) {
          const rest = rankCandidates(onSite).filter((u) => u !== picked);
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
    const ranked = rankCandidates(onSite);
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

  // Nothing resolved. If the site met us with a bot wall, say that instead of
  // implying we read the site and found no policies.
  if (walled) throw new SiteBlockedError(normalized);
  return null;
}

/**
 * Backward-compatible helper: ranked legal-link candidates from a site's static
 * HTML. Retained for callers that only want the static rung.
 */
export async function discoverLegalUrls(baseUrl: string): Promise<string[]> {
  const { links } = await linksFromStaticHtml(baseUrl);
  return rankCandidates(sameSiteLinks(links, baseUrl)).slice(0, 5);
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
