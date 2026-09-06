/**
 * Discovery's *continuation* contract: what happens when the curated URL is
 * wrong.
 *
 * Separate from discovery.test.ts because these cases need `./net-guard` and
 * `./extract` mocked, and that file unit-tests real functions out of `./extract`
 * (parseLinks, readerBlocked) which a module mock would replace.
 *
 * The bug being pinned down: a scan of adobe.com failed with "couldn't find a
 * Terms page" while `site_registry` held `https://www.adobe.com/terms`, an
 * HTTP 404. Rung 2 returned that single candidate and stopped, so the
 * common-path probe — which resolves /legal/terms in under two seconds — never
 * ran. 57% of the 2,865 registry rows are the same shape of guess, so the fix
 * has to be structural, not a data correction.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const safeFetch = vi.fn();
const fetchLinks = vi.fn();
const searchWeb = vi.fn();

vi.mock("@/lib/analysis/net-guard", () => ({
  safeFetch: (...args: unknown[]) => safeFetch(...args),
  BlockedUrlError: class BlockedUrlError extends Error {},
}));
vi.mock("@/lib/analysis/extract", () => ({
  fetchLinks: (...args: unknown[]) => fetchLinks(...args),
  searchWeb: (...args: unknown[]) => searchWeb(...args),
}));

import { discoverLegalDoc, SiteBlockedError } from "@/lib/analysis/discovery";

/** Minimal Response stand-in: probing reads only `ok`, `status` and `url`. */
function res(status: number, url: string) {
  return { ok: status >= 200 && status < 300, status, url, body: null };
}

/**
 * Route probe responses by path; anything unlisted 404s like a real site.
 *
 * A 200 resolves to the URL the probe actually lands on after redirects, which
 * is Adobe's shape exactly: /legal/terms requested on the apex host answers at
 * www.adobe.com/legal/terms.html. safeFetch reports that final URL, and it's the
 * final URL — not the one we asked for — that becomes the candidate.
 */
function probeRouter(map: Record<string, number>) {
  return async (raw: string) => {
    const url = new URL(raw);
    const status = map[url.pathname] ?? 404;
    if (status !== 200) return res(status, raw);
    if (!url.hostname.startsWith("www.")) url.hostname = `www.${url.hostname}`;
    url.pathname += ".html";
    return res(200, url.toString());
  };
}

/**
 * Like {@link probeRouter} but without the redirect: the probe lands on exactly
 * the URL it asked for. Needed to reproduce a soft 404 — a page that answers 200
 * at its own address and only fails once the *content* is read, which is the case
 * where the ladder would otherwise re-offer the URL the engine just rejected.
 */
function plainRouter(map: Record<string, number>) {
  return async (raw: string) => res(map[new URL(raw).pathname] ?? 404, raw);
}

const DEAD_REGISTRY_URL = "https://www.adobe.example/terms";
const REAL_TERMS = "https://www.adobe.example/legal/terms.html";

beforeEach(() => {
  vi.clearAllMocks();
  fetchLinks.mockResolvedValue({ links: [], blocked: false });
  searchWeb.mockResolvedValue([]);
});

describe("discoverLegalDoc — continuation past a wrong curated URL", () => {
  it("hands back a continuation instead of a dead end", async () => {
    safeFetch.mockImplementation(probeRouter({ "/legal/terms": 200 }));

    const result = await discoverLegalDoc("https://adobe.example", {
      lookupRegistry: async () => DEAD_REGISTRY_URL,
    });

    expect(result?.rung).toBe("known-site");
    expect(result?.candidates).toEqual([DEAD_REGISTRY_URL]);
    expect(typeof result?.continue).toBe("function");
  });

  it("costs nothing until the continuation is actually called", async () => {
    // The whole point of 2,865 registry rows is skipping the ladder. A row that
    // works must not start paying for probes it will never need.
    safeFetch.mockImplementation(probeRouter({ "/legal/terms": 200 }));

    await discoverLegalDoc("https://adobe.example", {
      lookupRegistry: async () => DEAD_REGISTRY_URL,
    });

    expect(safeFetch).not.toHaveBeenCalled();
    expect(fetchLinks).not.toHaveBeenCalled();
    expect(searchWeb).not.toHaveBeenCalled();
  });

  it("resolves the real document when the continuation runs", async () => {
    safeFetch.mockImplementation(probeRouter({ "/legal/terms": 200 }));

    const result = await discoverLegalDoc("https://adobe.example", {
      lookupRegistry: async () => DEAD_REGISTRY_URL,
    });
    const resumed = await result!.continue!();

    expect(resumed?.rung).toBe("common-path");
    expect(resumed?.canonicalUrl).toBe(REAL_TERMS);
    expect(resumed?.candidates).toContain(REAL_TERMS);
  });

  it("never offers the failed URL back as a candidate", async () => {
    // Re-fetching the URL the engine just rejected is a wasted Jina call. The
    // registry URL is a soft 404 here: HTTP 200 on a legal-looking path, so the
    // probe finds it again and only content validation knows better.
    safeFetch.mockImplementation(
      plainRouter({ "/terms": 200, "/legal/terms": 200 }),
    );

    const result = await discoverLegalDoc("https://www.adobe.example", {
      lookupRegistry: async () => DEAD_REGISTRY_URL,
    });
    const resumed = await result!.continue!();

    expect(resumed?.candidates).not.toContain(DEAD_REGISTRY_URL);
    expect(resumed?.candidates).toContain(
      "https://www.adobe.example/legal/terms",
    );
  });

  it("returns null when the only thing the ladder finds is the failed URL", async () => {
    // Excluding every candidate leaves nothing to report. Returning the empty
    // result instead would send the engine back for a fetch it already made.
    safeFetch.mockImplementation(plainRouter({ "/terms": 200 }));

    const result = await discoverLegalDoc("https://www.adobe.example", {
      lookupRegistry: async () => DEAD_REGISTRY_URL,
    });

    expect(await result!.continue!()).toBeNull();
  });

  it("returns null from the continuation when the ladder finds nothing either", async () => {
    safeFetch.mockImplementation(probeRouter({}));

    const result = await discoverLegalDoc("https://nothing.example", {
      lookupRegistry: async () => "https://nothing.example/terms",
    });

    expect(await result!.continue!()).toBeNull();
  });

  it("surfaces a bot wall from the continuation rather than reporting no docs", async () => {
    // A walled site the registry has a stale row for must still report
    // "blocked", not "we looked and it has no policies".
    safeFetch.mockImplementation(async (raw: string) => res(403, raw));
    fetchLinks.mockResolvedValue({ links: [], blocked: true });

    const result = await discoverLegalDoc("https://walled.example", {
      lookupRegistry: async () => "https://walled.example/terms",
    });

    await expect(result!.continue!()).rejects.toBeInstanceOf(SiteBlockedError);
  });
});

describe("discoverLegalDoc — continuation on a pasted URL", () => {
  it("lets a trusted paste degrade to the ladder when the page is dead", async () => {
    safeFetch.mockImplementation(probeRouter({ "/legal/terms": 200 }));

    const result = await discoverLegalDoc(
      "https://adobe.example/sozlesmeler/gizlilik",
      { trustInput: true },
    );

    expect(result?.rung).toBe("direct");
    expect(typeof result?.continue).toBe("function");
    expect((await result!.continue!())?.canonicalUrl).toBe(REAL_TERMS);
  });
});

describe("discoverLegalDoc — rungs that are already the ladder", () => {
  it("carries no continuation when the probe itself resolved the site", async () => {
    // Nothing was skipped, so there is nothing to resume. An absent `continue`
    // is what tells the engine it has exhausted discovery.
    safeFetch.mockImplementation(probeRouter({ "/legal/terms": 200 }));

    const result = await discoverLegalDoc("https://adobe.example", {
      lookupRegistry: async () => null,
    });

    expect(result?.rung).toBe("common-path");
    expect(result?.continue).toBeUndefined();
  });
});
