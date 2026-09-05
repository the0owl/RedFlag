const JINA_READER = "https://r.jina.ai/";
const JINA_SEARCH = "https://s.jina.ai/";

const READ_TIMEOUT_MS = 30000;

/**
 * Fetch a URL as clean Markdown via Jina Reader. Jina renders JS, so this works
 * on SPA/bot-guarded sites that a plain fetch can't read. An optional
 * JINA_API_KEY raises rate limits but isn't required.
 */
export async function fetchReadable(url: string): Promise<string> {
  const headers: Record<string, string> = {
    accept: "text/plain",
    "x-return-format": "markdown",
  };
  const key = process.env.JINA_API_KEY;
  if (key) headers.authorization = `Bearer ${key}`;

  const res = await fetch(`${JINA_READER}${url}`, {
    headers,
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`reader_failed_${res.status}`);
  return (await res.text()).trim();
}

export interface PageLink {
  url: string;
  text: string;
}

/**
 * Titles a bot wall serves instead of the page. Deliberately phrases, not bare
 * words: a real page called "Security — Acme" or "Privacy Policy" must not be
 * mistaken for a challenge, so "security" and "verification" only count when
 * they appear in wording no ordinary page title uses.
 */
const WALL_TITLE_CUES: RegExp[] = [
  /just a moment/i,
  /attention required/i,
  /one more step/i,
  /(please|one moment) wait/i,
  /checking (your|if the site)/i,
  /(verify|verifying) you are (human|not a robot)/i,
  /are you a (robot|human)/i,
  /human verification|security verification/i,
  /you have been blocked|access (denied|to this page has been denied)/i,
  /ddos[- ]?guard/i,
  /\b(403 )?forbidden\b/i,
];

/**
 * True when a reader payload is a bot wall rather than the page we asked for.
 *
 * This matters because a challenge page still parses: it has a title, a body and
 * links, so every heuristic downstream reads it as a real page. For a
 * Cloudflare-protected site the only cued link on the interstitial is
 * Cloudflare's *own* privacy policy, which is a genuine legal document and
 * therefore passes content validation — the scan then reports Cloudflare's
 * policy as the site's. Knowing the page was a wall is what lets us say so
 * instead of guessing.
 *
 * Two sources, because Jina answers in both shapes: its explicit `warning`
 * field (set when it detects a CAPTCHA), and the page title it did manage to
 * read. `rawText` is checked as well since the reader occasionally returns a
 * body that isn't parseable JSON, which would otherwise hide the warning.
 */
export function readerBlocked(json: unknown, rawText = ""): boolean {
  const root = (json ?? {}) as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown>;

  const warning = typeof data.warning === "string" ? data.warning : "";
  if (/captcha/i.test(warning)) return true;
  // Jina's warning survives verbatim in an unparseable body too.
  if (rawText && /"warning"\s*:\s*"[^"]*captcha/i.test(rawText)) return true;

  const title = typeof data.title === "string" ? data.title : "";
  return WALL_TITLE_CUES.some((re) => re.test(title));
}

/** A reader pass over a page: its outbound links, and whether a wall answered. */
export interface PageLinks {
  links: PageLink[];
  /** True when the page we read was a bot challenge, not the site. */
  blocked: boolean;
}

/**
 * Fetch a page *through Jina* and return its outbound links (absolute URLs with
 * anchor text). Because Jina renders the page first, this surfaces footer legal
 * links that only appear after JS runs — the key to discovering Terms/Privacy on
 * sites like TikTok. Parsed defensively: the links summary may arrive as a JSON
 * object, a JSON array, or (fallback) markdown anchors in the content.
 *
 * `blocked` reports that the page was a bot challenge. The links are still
 * returned — they are just the wall's own links, which is exactly why the caller
 * has to know.
 */
export async function fetchLinks(url: string): Promise<PageLinks> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "x-return-format": "markdown",
    "x-with-links-summary": "true",
  };
  const key = process.env.JINA_API_KEY;
  if (key) headers.authorization = `Bearer ${key}`;

  const res = await fetch(`${JINA_READER}${url}`, {
    headers,
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`reader_failed_${res.status}`);

  const raw = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // Not JSON — treat the whole body as markdown below.
  }

  return {
    links: parseLinks(json, json ? "" : raw),
    blocked: readerBlocked(json, raw),
  };
}

// Split out from fetchLinks so it can be unit-tested without a network call.
export function parseLinks(json: unknown, rawMarkdown: string): PageLink[] {
  const out: PageLink[] = [];
  const seen = new Set<string>();
  const push = (u: unknown, t: unknown) => {
    if (typeof u !== "string" || !/^https?:\/\//i.test(u)) return;
    if (seen.has(u)) return;
    seen.add(u);
    out.push({ url: u, text: typeof t === "string" ? t : "" });
  };

  const root = (json ?? {}) as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown>;
  const links = data.links;

  if (links && typeof links === "object" && !Array.isArray(links)) {
    // { "Terms of Service": "https://…/terms", … }
    for (const [text, u] of Object.entries(links as Record<string, unknown>)) {
      push(u, text);
    }
  } else if (Array.isArray(links)) {
    for (const item of links) {
      if (typeof item === "string") push(item, "");
      else if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        push(o.url ?? o.href, o.text ?? o.title);
      }
    }
  }

  // Fallback / supplement: markdown anchors in the content (or the raw body).
  const content =
    typeof data.content === "string" ? (data.content as string) : rawMarkdown;
  if (content) {
    const re = /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) push(m[2], m[1]);
  }

  return out;
}

/**
 * Web search via Jina Search (reuses the same integration/key as the reader).
 * Returns result pages as PageLink[] (url + title). Used as a last-resort
 * discovery rung when a site doesn't expose its legal links on the homepage.
 */
export async function searchWeb(query: string): Promise<PageLink[]> {
  const headers: Record<string, string> = { accept: "application/json" };
  const key = process.env.JINA_API_KEY;
  if (key) headers.authorization = `Bearer ${key}`;

  const res = await fetch(`${JINA_SEARCH}?q=${encodeURIComponent(query)}`, {
    headers,
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`search_failed_${res.status}`);

  const raw = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // Not JSON — treat the whole body as markdown below.
  }
  return parseSearchResults(json, json ? "" : raw);
}

// Split out from searchWeb so it can be unit-tested without a network call.
export function parseSearchResults(
  json: unknown,
  rawMarkdown: string,
): PageLink[] {
  const out: PageLink[] = [];
  const seen = new Set<string>();
  const push = (u: unknown, t: unknown) => {
    if (typeof u !== "string" || !/^https?:\/\//i.test(u)) return;
    if (seen.has(u)) return;
    seen.add(u);
    out.push({ url: u, text: typeof t === "string" ? t : "" });
  };

  const root = (json ?? {}) as Record<string, unknown>;
  const data = root.data ?? root.results ?? root;
  if (Array.isArray(data)) {
    for (const item of data) {
      if (typeof item === "string") push(item, "");
      else if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        push(o.url ?? o.link ?? o.href, o.title ?? o.text ?? o.name);
      }
    }
  }

  // Fallback: markdown anchors in the raw body (non-JSON responses).
  if (out.length === 0 && rawMarkdown) {
    const re = /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(rawMarkdown)) !== null) push(m[2], m[1]);
  }
  return out;
}
