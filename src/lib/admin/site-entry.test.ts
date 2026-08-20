import { describe, it, expect } from "vitest";
import {
  normalizeSiteEntry,
  prepareSiteImport,
} from "@/lib/admin/site-entry";

describe("normalizeSiteEntry", () => {
  it("derives the registrable domain and adds a scheme", () => {
    const result = normalizeSiteEntry({
      name: "Example",
      siteUrl: "example.com",
      tosUrl: "example.com/terms",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        domain: "example.com",
        name: "Example",
        site_url: "https://example.com",
        tos_url: "https://example.com/terms",
      },
    });
  });

  it("keeps www in the stored URL but not in the lookup key", () => {
    // The key has to match registrableDomain(scannedUrl), which strips www.
    const result = normalizeSiteEntry({
      name: "Google",
      siteUrl: "https://www.google.com",
      tosUrl: "https://policies.google.com/terms",
    });
    expect(result.ok && result.value.domain).toBe("google.com");
    expect(result.ok && result.value.site_url).toBe("https://www.google.com");
  });

  it("lowercases a shouty host", () => {
    const result = normalizeSiteEntry({ name: "X", siteUrl: "EXAMPLE.COM" });
    expect(result.ok && result.value.domain).toBe("example.com");
    expect(result.ok && result.value.site_url).toBe("https://example.com");
  });

  it("collapses a subdomain to its apex for the key", () => {
    const result = normalizeSiteEntry({
      name: "Zoom",
      siteUrl: "https://explore.zoom.us/en/",
    });
    expect(result.ok && result.value.domain).toBe("zoom.us");
  });

  it("drops only a lone trailing slash", () => {
    const bare = normalizeSiteEntry({ name: "X", siteUrl: "https://x.com/" });
    expect(bare.ok && bare.value.site_url).toBe("https://x.com");
    const withPath = normalizeSiteEntry({
      name: "X",
      siteUrl: "https://x.com/en/",
    });
    expect(withPath.ok && withPath.value.site_url).toBe("https://x.com/en/");
  });

  it("trims the name", () => {
    const result = normalizeSiteEntry({ name: "  Example  ", siteUrl: "x.com" });
    expect(result.ok && result.value.name).toBe("Example");
  });

  it("accepts a ToS URL on a different domain", () => {
    // reddit.com's user agreement lives on redditinc.com — the whole reason the
    // registry exists, so this must not be treated as a mismatch.
    const result = normalizeSiteEntry({
      name: "Reddit",
      siteUrl: "reddit.com",
      tosUrl: "https://www.redditinc.com/policies/user-agreement",
    });
    expect(result.ok && result.value.tos_url).toBe(
      "https://www.redditinc.com/policies/user-agreement",
    );
    expect(result.ok && result.value.domain).toBe("reddit.com");
  });

  it("stores a missing ToS URL as null", () => {
    for (const tosUrl of [undefined, "", "   "]) {
      const result = normalizeSiteEntry({ name: "X", siteUrl: "x.com", tosUrl });
      expect(result.ok && result.value.tos_url).toBeNull();
    }
  });

  it("rejects a blank name", () => {
    expect(normalizeSiteEntry({ name: "   ", siteUrl: "x.com" })).toEqual({
      ok: false,
      problem: "missingName",
    });
  });

  it.each(["", "   ", "not a url", "localhost", "https://"])(
    "rejects site URL %j",
    (siteUrl) => {
      expect(normalizeSiteEntry({ name: "X", siteUrl })).toEqual({
        ok: false,
        problem: "invalidSiteUrl",
      });
    },
  );

  it("rejects an unparseable ToS URL", () => {
    expect(
      normalizeSiteEntry({ name: "X", siteUrl: "x.com", tosUrl: "terms" }),
    ).toEqual({ ok: false, problem: "invalidTosUrl" });
  });
});

describe("prepareSiteImport", () => {
  it("normalizes every row of a clean file", () => {
    const csv = [
      "website name,website URL,website TOS URL",
      "Example,example.com,example.com/terms",
      "Acme,https://acme.io/,https://legal.acme.io/tos",
    ].join("\n");
    const result = prepareSiteImport(csv);
    expect(result).toEqual({
      ok: true,
      skipped: [],
      entries: [
        {
          domain: "example.com",
          name: "Example",
          site_url: "https://example.com",
          tos_url: "https://example.com/terms",
        },
        {
          domain: "acme.io",
          name: "Acme",
          site_url: "https://acme.io",
          tos_url: "https://legal.acme.io/tos",
        },
      ],
    });
  });

  it("imports the good rows and reports the bad ones by line", () => {
    const csv = [
      "name,url,tos url",
      "Good,good.com,good.com/terms",
      ",orphan.com,orphan.com/terms",
      "Broken,not a url,x.com/terms",
      "BadTos,badtos.com,terms",
      "Also Good,also-good.com,",
    ].join("\n");
    const result = prepareSiteImport(csv);
    expect(result.ok && result.entries.map((e) => e.domain)).toEqual([
      "good.com",
      "also-good.com",
    ]);
    expect(result.ok && result.skipped).toEqual([
      { line: 3, problem: "missingName" },
      { line: 4, problem: "invalidSiteUrl" },
      { line: 5, problem: "invalidTosUrl" },
    ]);
  });

  it("keeps the first of two rows for the same site", () => {
    const csv = [
      "name,url,tos url",
      "First,example.com,example.com/terms",
      "Second,www.example.com,example.com/other",
    ].join("\n");
    const result = prepareSiteImport(csv);
    // Same derived domain, so the second row is a duplicate even though the URLs
    // differ. Neither row is obviously the right one, so we don't guess.
    expect(result.ok && result.entries).toHaveLength(1);
    expect(result.ok && result.entries[0].name).toBe("First");
    expect(result.ok && result.skipped).toEqual([
      { line: 3, problem: "duplicateInFile" },
    ]);
  });

  it("passes a header problem straight through", () => {
    expect(prepareSiteImport("name,notes\nExample,hi")).toEqual({
      ok: false,
      problem: "missingColumns",
    });
  });

  it("passes an empty file straight through", () => {
    expect(prepareSiteImport("")).toEqual({ ok: false, problem: "empty" });
  });

  it("accepts a file where every row is bad, with nothing to import", () => {
    const result = prepareSiteImport("name,url\n,\nBroken,nope");
    expect(result).toEqual({
      ok: true,
      entries: [],
      skipped: [{ line: 3, problem: "invalidSiteUrl" }],
    });
  });
});
