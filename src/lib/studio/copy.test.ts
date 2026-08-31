import { describe, it, expect } from "vitest";
import { parseDraft, type DraftRequest } from "./copy";
import type { Fact } from "./pack";

const facts: Fact[] = [
  {
    id: "scans.total",
    label: "documents scanned",
    value: 412,
    subject: null,
    source: "scans row count",
  },
];

const req: DraftRequest = {
  brief: "the corpus so far",
  locale: "en",
  facts,
  targets: [
    {
      platform: "instagram",
      template: "ig-carousel",
      cut: "dark",
      slideCount: 2,
    },
  ],
};

function reply(items: unknown): string {
  return JSON.stringify({ items });
}

const goodItem = {
  caption: "412 documents read so far.",
  hashtags: ["#privacy"],
  altText: "Carousel cover reading 412 documents read so far",
  slides: [
    { index: 0, headline: "412 documents read", factIds: ["scans.total"] },
    { index: 1, headline: "Here is what we found", factIds: [] },
  ],
};

describe("parseDraft", () => {
  it("returns one item per target, stamped with the requested target", () => {
    const items = parseDraft(reply([goodItem]), req);
    expect(items).toHaveLength(1);
    expect(items[0].platform).toBe("instagram");
    expect(items[0].template).toBe("ig-carousel");
    expect(items[0].cut).toBe("dark");
    expect(items[0].plate).toBeNull();
  });

  it("tolerates a fenced code block around the JSON", () => {
    const fenced = "```json\n" + reply([goodItem]) + "\n```";
    expect(parseDraft(fenced, req)).toHaveLength(1);
  });

  it("throws on a missing reply", () => {
    expect(() => parseDraft(undefined, req)).toThrow(/copy_empty/);
  });

  it("throws when the item count does not match the targets", () => {
    expect(() => parseDraft(reply([goodItem, goodItem]), req)).toThrow(
      /copy_item_count/,
    );
  });

  it("throws when a target's slide count is not met", () => {
    const short = { ...goodItem, slides: [goodItem.slides[0]] };
    expect(() => parseDraft(reply([short]), req)).toThrow(/copy_slide_count/);
  });

  it("throws when the copy contains an ungrounded number", () => {
    const bad = {
      ...goodItem,
      caption: "9 out of 10 policies hide this.",
    };
    expect(() => parseDraft(reply([bad]), req)).toThrow(/copy_ungrounded/);
  });

  it("throws when the schema is violated", () => {
    const bad = { ...goodItem, altText: "" };
    expect(() => parseDraft(reply([bad]), req)).toThrow();
  });

  it("renumbers slide indexes so they are contiguous from zero", () => {
    const odd = {
      ...goodItem,
      slides: [
        { index: 7, headline: "a", factIds: [] },
        { index: 9, headline: "b", factIds: [] },
      ],
    };
    expect(parseDraft(reply([odd]), req)[0].slides.map((s) => s.index)).toEqual([
      0, 1,
    ]);
  });

  it("drops a hashtag that is not a single word rather than failing the draft", () => {
    const bad = { ...goodItem, hashtags: ["#privacy", "#two words", "terms"] };
    expect(parseDraft(reply([bad]), req)[0].hashtags).toEqual(["#privacy"]);
  });
});
