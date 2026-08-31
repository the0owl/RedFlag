import { describe, it, expect } from "vitest";
import { validateGrounding, lintPack } from "./validate";
import type { ContentPack, Fact } from "./pack";

const facts: Fact[] = [
  {
    id: "scans.total",
    label: "documents scanned",
    value: 412,
    subject: null,
    source: "scans row count",
  },
  {
    id: "scans.worst",
    label: "highest toxicity score",
    value: 82,
    subject: "alpha.com",
    source: "scans.id s1",
  },
];

describe("validateGrounding", () => {
  it("accepts copy whose numbers are all facts", () => {
    expect(
      validateGrounding("412 documents read. The worst scored 82.", facts),
    ).toEqual([]);
  });

  it("rejects a fabricated statistic", () => {
    const v = validateGrounding("9 out of 10 policies hide this.", facts);
    expect(v).toHaveLength(1);
    expect(v[0].code).toBe("ungrounded-number");
    expect(v[0].message).toContain("9");
  });

  it("allows a four-digit year", () => {
    expect(validateGrounding("Updated in 2026.", facts)).toEqual([]);
  });

  it("allows the fixed band edges", () => {
    expect(
      validateGrounding("Bands are 0-33, 34-66 and 67-100.", facts),
    ).toEqual([]);
  });

  it("allows a slide ordinal up to 10", () => {
    expect(validateGrounding("3 of 7", facts)).toEqual([]);
  });

  it("allows a percentage that matches a fact", () => {
    expect(validateGrounding("82% flagged", facts)).toEqual([]);
  });

  it("rejects a percentage that matches nothing", () => {
    expect(validateGrounding("74% flagged", facts)).toHaveLength(1);
  });

  it("ignores numbers inside a domain", () => {
    expect(validateGrounding("Read web3.example.com's terms.", facts)).toEqual(
      [],
    );
  });
});

function pack(over: Partial<ContentPack> = {}): ContentPack {
  return {
    slug: "2026-08-31-p",
    createdAt: "2026-08-31T00:00:00.000Z",
    brief: "b",
    locale: "en",
    factPackId: "fp_1",
    facts,
    items: [
      {
        platform: "instagram",
        template: "ig-post",
        cut: "dark",
        caption: "82 out of 100. That is what alpha.com's terms scored.",
        hashtags: ["#privacy", "#terms"],
        altText: "Score card reading 82",
        slides: [{ index: 0, headline: "82 / 100", factIds: ["scans.worst"] }],
        plate: null,
        typeScale: 1,
      },
    ],
    ...over,
  };
}

describe("lintPack", () => {
  it("passes a clean pack", () => {
    expect(lintPack(pack())).toEqual([]);
  });

  /** A compare-card draws its two scores as type, so they are claims too. */
  function comparePack(compare: Array<{ label: string; score: number }>) {
    const p = pack();
    p.items[0].template = "compare-card";
    p.items[0].slides[0].compare = compare;
    return p;
  }

  it("passes a comparison whose both scores are facts", () => {
    const p = comparePack([
      { label: "alpha.com", score: 82 },
      { label: "beta.com", score: 33 },
    ]);
    expect(lintPack(p)).toEqual([]);
  });

  it("flags a compared score that is in no fact", () => {
    const p = comparePack([
      { label: "alpha.com", score: 82 },
      { label: "beta.com", score: 47 },
    ]);
    const v = lintPack(p).filter((x) => x.code === "ungrounded-compare");
    expect(v).toHaveLength(1);
    expect(v[0].message).toContain("47");
  });

  it("flags an ungrounded number in a caption", () => {
    const p = pack();
    p.items[0].caption = "Nine out of 10 sites — 91% — do this.";
    expect(lintPack(p).map((v) => v.code)).toContain("ungrounded-number");
  });

  it("flags missing alt text", () => {
    const p = pack();
    p.items[0].altText = "   ";
    expect(lintPack(p).map((v) => v.code)).toContain("missing-alt");
  });

  it("flags more than 8 hashtags", () => {
    const p = pack();
    p.items[0].hashtags = Array.from({ length: 9 }, (_, i) => `#t${i}`);
    expect(lintPack(p).map((v) => v.code)).toContain("hashtag-count");
  });

  it("flags a hashtag without a hash or with a space", () => {
    const p = pack();
    p.items[0].hashtags = ["privacy", "#two words"];
    expect(lintPack(p).filter((v) => v.code === "hashtag-format")).toHaveLength(
      2,
    );
  });

  it("flags a legal claim", () => {
    const p = pack();
    p.items[0].caption = "This clause is illegal and unenforceable.";
    expect(lintPack(p).map((v) => v.code)).toContain("legal-claim");
  });

  it("flags hype punctuation and emoji sirens", () => {
    const p = pack();
    p.items[0].caption = "SHOCKING!! 🚨 what they hide";
    const codes = lintPack(p).map((v) => v.code);
    expect(codes).toContain("hype");
  });

  it("flags a headline too long to fit the plate", () => {
    const p = pack();
    p.items[0].slides[0].headline = "word ".repeat(40).trim();
    expect(lintPack(p).map((v) => v.code)).toContain("headline-too-long");
  });

  it("flags a slide citing a fact id that is not in the pack", () => {
    const p = pack();
    p.items[0].slides[0].factIds = ["scans.nope"];
    expect(lintPack(p).map((v) => v.code)).toContain("unknown-fact");
  });

  it("flags a plate on a template that has no plate region", () => {
    const p = pack();
    p.items[0].template = "ig-carousel";
    p.items[0].plate = {
      direction: "paper-texture",
      prompt: "p",
      assetName: "plate-0.png",
      accent: "brand",
    };
    expect(lintPack(p).map((v) => v.code)).toContain("plate-not-allowed");
  });

  it("flags an Arabic pack whose caption has no Arabic", () => {
    const p = pack({ locale: "ar" });
    expect(lintPack(p).map((v) => v.code)).toContain("locale-mismatch");
  });
});
