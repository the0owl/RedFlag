import { describe, it, expect } from "vitest";
import { assemblePack } from "./assemble";
import type { ContentItem, Fact } from "./pack";

const facts: Fact[] = [
  {
    id: "scans.total",
    label: "documents scanned",
    value: 412,
    subject: null,
    source: "scans row count",
  },
];

const items: ContentItem[] = [
  {
    platform: "x",
    template: "x-card",
    cut: "dark",
    caption: "412 documents read.",
    hashtags: ["#privacy"],
    altText: "A card reading 412 documents read",
    slides: [{ index: 0, headline: "412 read", factIds: ["scans.total"] }],
    plate: null,
    typeScale: 1,
  },
];

describe("assemblePack", () => {
  it("dates the slug from the given clock and keeps the brief", () => {
    const pack = assemblePack({
      brief: "Corpus update",
      locale: "en",
      facts,
      factPackId: "fp_1",
      items,
      now: new Date("2026-08-31T09:00:00.000Z"),
    });
    expect(pack.slug).toBe("2026-08-31-corpus-update");
    expect(pack.brief).toBe("Corpus update");
    expect(pack.createdAt).toBe("2026-08-31T09:00:00.000Z");
    expect(pack.factPackId).toBe("fp_1");
  });

  it("inlines the facts so the pack renders the same a month later", () => {
    const pack = assemblePack({
      brief: "b",
      locale: "en",
      facts,
      factPackId: "fp_1",
      items,
      now: new Date("2026-08-31T09:00:00.000Z"),
    });
    expect(pack.facts).toEqual(facts);
  });

  it("refuses to assemble a pack with no items", () => {
    expect(() =>
      assemblePack({
        brief: "b",
        locale: "en",
        facts,
        factPackId: "fp_1",
        items: [],
        now: new Date("2026-08-31T09:00:00.000Z"),
      }),
    ).toThrow();
  });
});
