import { describe, it, expect } from "vitest";
import { assetFileName, itemCopyBlock, packCopyBlock } from "./export-text";
import type { ContentPack } from "./pack";

const pack: ContentPack = {
  slug: "2026-08-31-corpus",
  createdAt: "2026-08-31T09:00:00.000Z",
  brief: "Corpus update",
  locale: "en",
  factPackId: "fp_1",
  facts: [
    {
      id: "scans.total",
      label: "documents scanned",
      value: 412,
      subject: null,
      source: "scans row count",
    },
  ],
  items: [
    {
      platform: "instagram",
      template: "ig-carousel",
      cut: "dark",
      caption: "412 documents read.",
      hashtags: ["#privacy", "#terms"],
      altText: "Carousel cover reading 412 documents read",
      slides: [
        { index: 0, headline: "412 read", factIds: ["scans.total"] },
        { index: 1, headline: "Here is what we found", factIds: [] },
      ],
      plate: null,
      typeScale: 1,
    },
    {
      platform: "reddit",
      template: "reddit-image",
      cut: "paper",
      caption: "What 412 documents say",
      hashtags: [],
      altText: "A card reading 412",
      body: "We read 412 documents.\n\nHere is the short version.",
      slides: [
        { index: 0, headline: "412 documents", factIds: ["scans.total"] },
      ],
      plate: null,
      typeScale: 1,
    },
  ],
};

describe("assetFileName", () => {
  it("numbers slides from one and names the template", () => {
    expect(assetFileName(pack, 0, 0)).toBe(
      "2026-08-31-corpus-1-ig-carousel-01.png",
    );
    expect(assetFileName(pack, 0, 1)).toBe(
      "2026-08-31-corpus-1-ig-carousel-02.png",
    );
  });

  it("keeps the item ordinal so two items of one template never collide", () => {
    expect(assetFileName(pack, 1, 0)).toBe(
      "2026-08-31-corpus-2-reddit-image-01.png",
    );
  });
});

describe("itemCopyBlock", () => {
  it("puts the caption, hashtags and alt text in a paste-ready order", () => {
    const block = itemCopyBlock(pack, 0);
    expect(block).toContain("412 documents read.");
    expect(block).toContain("#privacy #terms");
    expect(block).toContain("ALT: Carousel cover reading 412 documents read");
  });

  it("omits the hashtag line when there are none", () => {
    expect(itemCopyBlock(pack, 1)).not.toContain("#");
  });

  it("includes the markdown body for a Reddit item", () => {
    expect(itemCopyBlock(pack, 1)).toContain("We read 412 documents.");
  });

  it("lists the alt text once per item, not once per slide", () => {
    const block = itemCopyBlock(pack, 0);
    expect(block.match(/ALT:/g)).toHaveLength(1);
  });
});

describe("packCopyBlock", () => {
  it("separates items with a rule and heads each one with its file prefix", () => {
    const block = packCopyBlock(pack);
    expect(block).toContain("2026-08-31-corpus-1-ig-carousel");
    expect(block).toContain("2026-08-31-corpus-2-reddit-image");
    expect(block.split("\n---\n")).toHaveLength(2);
  });

  it("names the facts at the foot so a reviewer can check every number", () => {
    expect(packCopyBlock(pack)).toContain("scans.total = 412 (scans row count)");
  });
});
