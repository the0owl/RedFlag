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
 * Fetch a page *through Jina* and return its outbound links (absolute URLs with
 * anchor text). Because Jina renders the page first, this surfaces footer legal
 * links that only appear after JS runs — the key to discovering Terms/Privacy on
 * sites like TikTok. Parsed defensively: the links summary may arrive as a JSON
 * object, a JSON array, or (fallback) markdown anchors in the content.
 */
export async function fetchLinks(url: string): Promise<PageLink[]> {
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

  return parseLinks(json, json ? "" : raw);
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
