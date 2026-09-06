import { describe, it, expect } from "vitest";
import {
  normalizeUrl,
  looksLikeLegalDoc,
  looksLikeLegalTarget,
  isErrorPagePath,
  registrableDomain,
  lookupKnownLegalUrl,
  scoreCandidate,
  rankCandidates,
  sameRegistrableDomain,
  sameSiteLinks,
  discoverLegalDoc,
} from "@/lib/analysis/discovery";
import { parseLinks, parseSearchResults, readerBlocked } from "@/lib/analysis/extract";
import { chooseFromModelReply } from "@/lib/analysis/ai";
import { looksLikeLegalText } from "@/lib/analysis/validate";
import { KNOWN_LEGAL_URLS } from "@/lib/analysis/known-sites";

describe("normalizeUrl", () => {
  it("prepends https:// when missing", () => {
    expect(normalizeUrl("tiktok.com")).toBe("https://tiktok.com/");
  });
  it("keeps an existing scheme", () => {
    expect(normalizeUrl("http://example.com/terms")).toBe("http://example.com/terms");
  });
  it("rejects hostnames without a dot", () => {
    expect(normalizeUrl("localhost")).toBeNull();
  });
  it("strips credentials, which read as one host and resolve to another", () => {
    // `https://itsflag.com@evil.com/` looks like our own site to a human but
    // fetches evil.com, and nothing downstream — registry key, cache key, scan
    // record — wants credentials in it.
    expect(normalizeUrl("https://itsflag.com@evil.com/terms")).toBe(
      "https://evil.com/terms",
    );
    expect(normalizeUrl("https://user:pw@example.com/")).toBe("https://example.com/");
  });
  it("rejects empty input", () => {
    expect(normalizeUrl("   ")).toBeNull();
  });
});

describe("looksLikeLegalDoc", () => {
  it.each([
    "https://x.com/terms",
    "https://x.com/privacy-policy",
    "https://x.com/legal/terms-of-use",
    "https://x.com/policies",
    "https://x.com/شروط-الخدمة",
  ])("true for %s", (url) => {
    expect(looksLikeLegalDoc(url)).toBe(true);
  });
  it.each(["https://x.com", "https://x.com/about", "https://x.com/help"])(
    "false for %s",
    (url) => {
      expect(looksLikeLegalDoc(url)).toBe(false);
    },
  );
});

describe("scoreCandidate", () => {
  it("scores terms above privacy", () => {
    expect(scoreCandidate("terms of service https://x.com/terms")).toBeGreaterThan(
      scoreCandidate("privacy policy https://x.com/privacy"),
    );
  });
  it("gives non-legal links a zero score", () => {
    expect(scoreCandidate("about us https://x.com/about")).toBe(0);
  });
});

describe("rankCandidates — deterministic total order", () => {
  const candidates = [
    { url: "https://x.com/privacy", text: "Privacy Policy" },
    { url: "https://x.com/terms", text: "Terms of Service" },
    { url: "https://x.com/about", text: "About us" }, // score 0 → dropped
    { url: "https://x.com/legal", text: "Legal" },
  ];

  it("ranks terms first, drops zero-score links", () => {
    const ranked = rankCandidates(candidates);
    expect(ranked[0]).toBe("https://x.com/terms");
    expect(ranked).not.toContain("https://x.com/about");
  });

  it("is independent of input order", () => {
    const shuffled = [candidates[2], candidates[0], candidates[3], candidates[1]];
    expect(rankCandidates(candidates)).toEqual(rankCandidates(shuffled));
  });

  it("breaks score ties by URL ascending", () => {
    const tie = [
      { url: "https://x.com/b/privacy", text: "Privacy" },
      { url: "https://x.com/a/privacy", text: "Privacy" },
    ];
    expect(rankCandidates(tie)).toEqual([
      "https://x.com/a/privacy",
      "https://x.com/b/privacy",
    ]);
  });

  it("de-duplicates by URL keeping the max score", () => {
    const dupes = [
      { url: "https://x.com/terms", text: "" },
      { url: "https://x.com/terms", text: "Terms of Service and Conditions" },
    ];
    expect(rankCandidates(dupes)).toEqual(["https://x.com/terms"]);
  });
});

describe("parseLinks — defensive shapes", () => {
  it("parses a JSON links object (text → url)", () => {
    const json = {
      data: { links: { "Terms of Service": "https://x.com/terms", Home: "https://x.com" } },
    };
    const links = parseLinks(json, "");
    expect(links).toContainEqual({ url: "https://x.com/terms", text: "Terms of Service" });
  });

  it("parses a JSON links array of objects", () => {
    const json = { data: { links: [{ url: "https://x.com/privacy", text: "Privacy" }] } };
    expect(parseLinks(json, "")).toContainEqual({
      url: "https://x.com/privacy",
      text: "Privacy",
    });
  });

  it("parses markdown anchors from content", () => {
    const json = {
      data: { content: "See our [Terms](https://x.com/terms) and [Privacy](https://x.com/privacy)." },
    };
    const urls = parseLinks(json, "").map((l) => l.url);
    expect(urls).toEqual(["https://x.com/terms", "https://x.com/privacy"]);
  });

  it("falls back to raw markdown when the body isn't JSON", () => {
    const raw = "Footer: [Legal](https://x.com/legal)";
    expect(parseLinks(null, raw)).toContainEqual({
      url: "https://x.com/legal",
      text: "Legal",
    });
  });

  it("de-duplicates across sources", () => {
    const json = {
      data: {
        links: { Terms: "https://x.com/terms" },
        content: "[Terms again](https://x.com/terms)",
      },
    };
    expect(parseLinks(json, "")).toHaveLength(1);
  });

  it("ignores non-http links", () => {
    const json = { data: { links: { Mail: "mailto:a@x.com", Terms: "https://x.com/terms" } } };
    const urls = parseLinks(json, "").map((l) => l.url);
    expect(urls).toEqual(["https://x.com/terms"]);
  });
});

describe("sameRegistrableDomain", () => {
  it("matches the same host", () => {
    expect(sameRegistrableDomain("https://x.com/terms", "https://x.com")).toBe(true);
  });
  it("matches a subdomain to its apex", () => {
    expect(sameRegistrableDomain("https://policies.x.com/terms", "https://x.com")).toBe(
      true,
    );
  });
  it("ignores a www. prefix", () => {
    expect(sameRegistrableDomain("https://www.x.com/terms", "https://x.com")).toBe(true);
  });
  it("rejects a different domain", () => {
    expect(sameRegistrableDomain("https://evil.com/terms", "https://x.com")).toBe(false);
  });
  it("rejects invalid input", () => {
    expect(sameRegistrableDomain("not a url", "https://x.com")).toBe(false);
  });
});

describe("sameSiteLinks — the bot-wall guard on scraped links", () => {
  it("keeps links on the site's own registrable domain", () => {
    const links = [
      { url: "https://x.com/terms", text: "Terms" },
      { url: "https://www.x.com/privacy", text: "Privacy" },
      { url: "https://policies.x.com/legal", text: "Legal" },
    ];
    expect(sameSiteLinks(links, "https://x.com")).toEqual(links);
  });

  it("drops links that belong to another company", () => {
    const links = [
      { url: "https://x.com/terms", text: "Terms" },
      { url: "https://tracker.example/privacy", text: "Privacy" },
    ];
    expect(sameSiteLinks(links, "https://x.com")).toEqual([
      { url: "https://x.com/terms", text: "Terms" },
    ]);
  });

  it("keeps nothing from a Cloudflare interstitial", () => {
    // Verbatim link set Jina returns for itemsatis.com, whose homepage answers
    // our reader with "Just a moment...". Cloudflare's own privacy policy was
    // the only cued link on the page, so it used to win the ranking outright
    // and get analyzed as if it were the site's policy.
    const interstitial = [
      {
        url: "https://www.cloudflare.com/?utm_source=challenge&utm_campaign=m",
        text: "Cloudflare",
      },
      { url: "https://www.cloudflare.com/privacypolicy/", text: "Privacy" },
    ];
    expect(sameSiteLinks(interstitial, "https://itemsatis.com/")).toEqual([]);
    // The old behaviour, kept as the thing we are guarding against.
    expect(rankCandidates(interstitial)).toEqual([
      "https://www.cloudflare.com/privacypolicy/",
    ]);
  });

  it("drops everything when the site has no registrable domain", () => {
    // Fail closed: an IP literal keys nothing, so no link can be proven to
    // belong to it.
    const links = [{ url: "https://x.com/terms", text: "Terms" }];
    expect(sameSiteLinks(links, "https://93.184.216.34/")).toEqual([]);
  });
});

describe("readerBlocked — Jina's bot-wall signals", () => {
  it("flags the CAPTCHA warning", () => {
    expect(
      readerBlocked({
        data: {
          title: "www.itemsatis.com",
          warning:
            "This page maybe requiring CAPTCHA, please make sure you are authorized to access this page.",
        },
      }),
    ).toBe(true);
  });

  it("flags a challenge page by title", () => {
    expect(readerBlocked({ data: { title: "Just a moment..." } })).toBe(true);
    expect(readerBlocked({ data: { title: "Attention Required! | Cloudflare" } })).toBe(
      true,
    );
  });

  it("does not flag a page that simply mentions security", () => {
    expect(
      readerBlocked({
        data: { title: "Security — Acme", content: "We take security seriously." },
      }),
    ).toBe(false);
  });

  it("does not flag a normal reader payload", () => {
    expect(readerBlocked({ data: { title: "Terms of Service — Acme" } })).toBe(false);
    expect(readerBlocked(null)).toBe(false);
  });
});

describe("chooseFromModelReply — only accepts an offered URL", () => {
  const urls = ["https://x.com/terms", "https://x.com/privacy"];

  it("returns a JSON-picked URL that is in the candidate set", () => {
    expect(chooseFromModelReply('{"url": "https://x.com/terms"}', urls)).toBe(
      "https://x.com/terms",
    );
  });
  it("parses a fenced JSON block", () => {
    expect(
      chooseFromModelReply('```json\n{"url":"https://x.com/privacy"}\n```', urls),
    ).toBe("https://x.com/privacy");
  });
  it("extracts a bare URL from prose", () => {
    expect(
      chooseFromModelReply("The terms are at https://x.com/terms here.", urls),
    ).toBe("https://x.com/terms");
  });
  it("tolerates a trailing-slash difference, returning the candidate's form", () => {
    expect(chooseFromModelReply('{"url":"https://x.com/terms/"}', urls)).toBe(
      "https://x.com/terms",
    );
  });
  it("rejects a hallucinated URL not in the set", () => {
    expect(chooseFromModelReply('{"url":"https://x.com/made-up"}', urls)).toBeNull();
  });
  it("returns null on an empty choice", () => {
    expect(chooseFromModelReply('{"url":""}', urls)).toBeNull();
  });
  it("returns null on unparseable junk", () => {
    expect(chooseFromModelReply("no url here", urls)).toBeNull();
  });
});

describe("parseSearchResults — defensive shapes", () => {
  it("parses { data: [ {title, url} ] }", () => {
    const json = { data: [{ title: "Terms", url: "https://x.com/terms" }] };
    expect(parseSearchResults(json, "")).toContainEqual({
      url: "https://x.com/terms",
      text: "Terms",
    });
  });
  it("accepts alternate keys (name / link)", () => {
    const json = { data: [{ name: "Privacy", link: "https://x.com/privacy" }] };
    expect(parseSearchResults(json, "")).toContainEqual({
      url: "https://x.com/privacy",
      text: "Privacy",
    });
  });
  it("falls back to markdown anchors when the body isn't JSON", () => {
    const raw = "1. [Terms](https://x.com/terms)";
    expect(parseSearchResults(null, raw)).toContainEqual({
      url: "https://x.com/terms",
      text: "Terms",
    });
  });
  it("de-duplicates by URL", () => {
    const json = {
      data: [
        { title: "Terms", url: "https://x.com/terms" },
        { title: "Terms again", url: "https://x.com/terms" },
      ],
    };
    expect(parseSearchResults(json, "")).toHaveLength(1);
  });
  it("ignores non-http URLs", () => {
    const json = {
      data: [
        { title: "Mail", url: "mailto:a@x.com" },
        { title: "Terms", url: "https://x.com/terms" },
      ],
    };
    expect(parseSearchResults(json, "").map((r) => r.url)).toEqual([
      "https://x.com/terms",
    ]);
  });
});

describe("isErrorPagePath", () => {
  it.each([
    "https://www.tiktok.com/404?fromUrl=/terms",
    "https://x.com/404",
    "https://x.com/not-found",
    "https://x.com/page-not-found",
    "https://x.com/error",
    "https://x.com/legal/500",
    "https://x.com/404.html",
  ])("true for %s", (url) => {
    expect(isErrorPagePath(url)).toBe(true);
  });

  it.each([
    "https://x.com/legal/terms",
    "https://x.com/terms/404-policy", // "404" inside a longer segment
    "https://www.amazon.com/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQXXM",
  ])("false for %s", (url) => {
    expect(isErrorPagePath(url)).toBe(false);
  });
});

describe("looksLikeLegalTarget — the soft-404 guard", () => {
  it("rejects a soft-404 that smuggles the keyword in the query string", () => {
    const softFourOhFour = "https://www.tiktok.com/404?fromUrl=/terms";
    // The old whole-URL test accepted this, which is how a 404 page got analyzed.
    expect(looksLikeLegalDoc(softFourOhFour)).toBe(true);
    expect(looksLikeLegalTarget(softFourOhFour)).toBe(false);
  });

  it("accepts a real legal path", () => {
    expect(looksLikeLegalTarget("https://www.tiktok.com/legal/terms-of-service")).toBe(
      true,
    );
  });

  it("ignores legal keywords that appear only in the query string", () => {
    expect(looksLikeLegalTarget("https://x.com/home?ref=terms")).toBe(false);
  });
});

describe("registrableDomain", () => {
  it.each([
    ["https://x.com/terms", "x.com"],
    ["https://www.tiktok.com", "tiktok.com"],
    ["https://policies.google.com/terms", "google.com"],
    ["https://explore.zoom.us/en/terms", "zoom.us"],
    // A multi-label public suffix: the last two labels are the *suffix*, so
    // "co.uk" is not a domain and bbc.co.uk must not share a registry key with
    // every other .co.uk site.
    ["https://www.bbc.co.uk/terms", "bbc.co.uk"],
    ["https://shop.bbc.co.uk/legal", "bbc.co.uk"],
    ["https://www.gov.au/terms", "www.gov.au"],
    // Private suffixes count too: two GitHub Pages sites are separate parties.
    ["https://someone.github.io/tos", "someone.github.io"],
  ])("%s -> %s", (url, expected) => {
    expect(registrableDomain(url)).toBe(expected);
  });

  it.each([
    ["a bare public suffix", "https://co.uk/terms"],
    ["an IPv4 literal", "http://93.184.216.34/terms"],
    ["unparseable input", "not a url"],
  ])("returns null for %s", (_label, url) => {
    // Null is the safe answer: callers use this as a registry key, and a key of
    // "co.uk" would be one shared row for unrelated sites.
    expect(registrableDomain(url)).toBeNull();
  });

  it("falls back to the last label for a suffix the list doesn't know", () => {
    // Not a security property — an intranet name still gets a usable key. What
    // stops the app connecting to such a host is the egress guard, not this.
    expect(registrableDomain("http://internal.corp/terms")).toBe("internal.corp");
  });
});

describe("lookupKnownLegalUrl — curated registry", () => {
  it("resolves a bare homepage to the real ToS URL", () => {
    expect(lookupKnownLegalUrl("https://www.tiktok.com/")).toBe(
      "https://www.tiktok.com/legal/terms-of-service",
    );
  });

  it("resolves a site whose ToS lives on another domain", () => {
    expect(lookupKnownLegalUrl("https://www.reddit.com")).toBe(
      "https://www.redditinc.com/policies/user-agreement",
    );
  });

  it("matches any subdomain or path of a known site", () => {
    expect(lookupKnownLegalUrl("https://m.facebook.com/watch")).toBe(
      "https://www.facebook.com/legal/terms",
    );
  });

  it("aliases twitter.com to the x.com terms", () => {
    expect(lookupKnownLegalUrl("https://twitter.com")).toBe(
      lookupKnownLegalUrl("https://x.com"),
    );
  });

  it("returns null for an unknown site", () => {
    expect(lookupKnownLegalUrl("https://some-random-startup.example")).toBeNull();
  });

  it("returns null for unparseable input", () => {
    expect(lookupKnownLegalUrl("nonsense")).toBeNull();
  });

  it("stores every key as a bare lowercase registrable domain", () => {
    for (const key of Object.keys(KNOWN_LEGAL_URLS)) {
      expect(key).toBe(key.toLowerCase());
      expect(key.startsWith("www.")).toBe(false);
      expect(key).toContain(".");
    }
  });

  it("stores every value as an absolute https URL", () => {
    for (const value of Object.values(KNOWN_LEGAL_URLS)) {
      expect(value).toMatch(/^https:\/\//);
      expect(() => new URL(value)).not.toThrow();
    }
  });
});

describe("discoverLegalDoc — admin registry precedence", () => {
  // Every case here resolves on rung 1 or 2, so no network call is made.
  const TIKTOK_FILE_URL = KNOWN_LEGAL_URLS["tiktok.com"];
  const ADMIN_URL = "https://admin-entered.example/legal/terms";

  it("prefers an admin registry hit over the curated file", async () => {
    const result = await discoverLegalDoc("tiktok.com", {
      lookupRegistry: async () => ADMIN_URL,
    });
    expect(result).toMatchObject({
      canonicalUrl: ADMIN_URL,
      rung: "known-site",
      candidates: [ADMIN_URL],
    });
    // Rung 2 also hands back the ladder it skipped — see
    // discovery.continuation.test.ts for what calling it does.
    expect(typeof result?.continue).toBe("function");
  });

  it("is queried with the registrable domain, not the raw input", async () => {
    const seen: string[] = [];
    await discoverLegalDoc("https://m.tiktok.com/foryou?lang=en", {
      lookupRegistry: async (domain) => {
        seen.push(domain);
        return null;
      },
    });
    expect(seen).toEqual(["tiktok.com"]);
  });

  it("falls back to the curated file when the registry has no row", async () => {
    const result = await discoverLegalDoc("tiktok.com", {
      lookupRegistry: async () => null,
    });
    expect(result?.canonicalUrl).toBe(TIKTOK_FILE_URL);
  });

  it("falls back to the curated file when the registry throws", async () => {
    // A database outage must not break scanning for sites the file knows.
    const result = await discoverLegalDoc("tiktok.com", {
      lookupRegistry: async () => {
        throw new Error("connection refused");
      },
    });
    expect(result?.canonicalUrl).toBe(TIKTOK_FILE_URL);
  });

  it("resolves a site the curated file has never heard of", async () => {
    // The point of the feature: an admin adds a site and it resolves instantly
    // instead of walking the probe/scrape/search ladder.
    const result = await discoverLegalDoc("https://some-random-startup.example", {
      lookupRegistry: async () => ADMIN_URL,
    });
    expect(result).toMatchObject({
      canonicalUrl: ADMIN_URL,
      rung: "known-site",
      candidates: [ADMIN_URL],
    });
  });

  it("keeps the registry URL as a backup when the input is already a legal page", async () => {
    const pasted = "https://tiktok.com/legal/terms-of-service";
    const result = await discoverLegalDoc(pasted, {
      lookupRegistry: async () => ADMIN_URL,
    });
    expect(result?.rung).toBe("direct");
    expect(result?.candidates).toEqual([pasted, ADMIN_URL]);
  });
});

describe("looksLikeLegalText — content validation", () => {
  // Neutral padding: long enough to clear the length floor, with no legal or
  // error vocabulary of its own.
  const filler =
    "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. ".repeat(
      30,
    );

  const realTerms = [
    "Terms of Service",
    "By using this service you agree to be bound by these terms.",
    "Governing Law: the laws of the State of California apply.",
    "Limitation of Liability: we are not liable for indirect damages.",
    "We reserve the right to modify these terms at any time.",
    filler,
  ].join("\n");

  it("accepts a real terms document", () => {
    const verdict = looksLikeLegalText(realTerms);
    expect(verdict.ok).toBe(true);
    expect(verdict.signals).toBeGreaterThanOrEqual(3);
    expect(verdict.errors).toBe(0);
  });

  it("rejects a soft-404 body that still shows footer legal links", () => {
    // Shape of tiktok.com/404?fromUrl=/terms: HTTP 200, thin error copy, and a
    // footer linking Terms/Privacy — enough to fool a keyword check.
    const soft404 = [
      "404",
      "We couldn't find this page.",
      "Terms of Service",
      "Privacy Policy",
      filler,
    ].join("\n");
    const verdict = looksLikeLegalText(soft404);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toBe("error_page");
  });

  it("rejects a soft-500 error page", () => {
    // Shape of spotify.com/us/legal/terms/: HTTP 200, "This page got tripped up".
    const soft500 = [
      "This page got tripped up",
      "There was an error and we couldn't load the page. You could try refreshing.",
      filler,
    ].join("\n");
    const verdict = looksLikeLegalText(soft500);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toBe("error_page");
  });

  it("still accepts a dense legal document behind a consent banner", () => {
    const withBanner = [
      // A gate phrase, not a footer link: "Manage cookies" sits on real policies
      // too, so it is no longer a cue (see validate.test.ts).
      "Accept all cookies",
      "Terms of Service",
      "By using this service you agree to these terms.",
      "Governing Law and jurisdiction",
      "Arbitration and dispute resolution",
      "Limitation of Liability",
      "Intellectual property and copyright",
      "We reserve the right to change the service.",
      "We collect personal data as described in our Privacy Policy.",
      filler,
    ].join("\n");
    const verdict = looksLikeLegalText(withBanner);
    expect(verdict.errors).toBeGreaterThan(0);
    expect(verdict.signals).toBeGreaterThanOrEqual(6);
    expect(verdict.ok).toBe(true);
  });

  it("rejects text that is too short to be a policy", () => {
    expect(looksLikeLegalText("Terms of Service. You agree. Governing Law.").reason).toBe(
      "too_short",
    );
  });

  it("rejects a long page with no legal content", () => {
    const verdict = looksLikeLegalText(filler);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toBe("not_legal");
  });

  it("accepts an Arabic legal document", () => {
    const arabic = [
      "الشروط والأحكام",
      "سياسة الخصوصية",
      "حدود المسؤولية",
      "التحكيم وحل النزاعات",
      "هذا نص تجريبي للحشو فقط. ".repeat(60),
    ].join("\n");
    const verdict = looksLikeLegalText(arabic);
    expect(verdict.ok).toBe(true);
    expect(verdict.signals).toBeGreaterThanOrEqual(3);
  });

  it("handles empty input without throwing", () => {
    expect(looksLikeLegalText("").reason).toBe("too_short");
  });
});
