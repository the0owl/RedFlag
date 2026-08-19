import { describe, it, expect } from "vitest";
import {
  normalizeUrl,
  looksLikeLegalDoc,
  scoreCandidate,
  rankCandidates,
  sameRegistrableDomain,
} from "@/lib/analysis/discovery";
import { parseLinks, parseSearchResults } from "@/lib/analysis/extract";
import { chooseFromModelReply } from "@/lib/analysis/ai";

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
