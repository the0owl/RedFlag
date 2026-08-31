import { describe, it, expect } from "vitest";
import { parsePack, slugify, contentPackSchema } from "./pack";

const validPack = {
  slug: "2026-08-31-forced-arbitration",
  createdAt: "2026-08-31T10:00:00.000Z",
  brief: "Post about forced arbitration",
  locale: "en",
  factPackId: "fp_1",
  facts: [
    {
      id: "registry.total",
      label: "sites in the registry",
      value: 512,
      subject: null,
      source: "site_registry row count",
    },
  ],
  items: [
    {
      platform: "instagram",
      template: "ig-carousel",
      cut: "dark",
      caption: "512 sites read so far.",
      hashtags: ["#privacy", "#terms"],
      altText: "A carousel cover reading 512 sites read so far.",
      slides: [
        {
          index: 0,
          kicker: "01 — THE NUMBER",
          headline: "512 sites read so far.",
          factIds: ["registry.total"],
        },
      ],
    },
  ],
};

describe("contentPackSchema", () => {
  it("accepts a valid pack", () => {
    expect(parsePack(validPack).items[0].slides).toHaveLength(1);
  });

  it("defaults optional collections rather than leaving them undefined", () => {
    const pack = parsePack(validPack);
    expect(pack.items[0].plate).toBeNull();
    expect(pack.items[0].body).toBeUndefined();
  });

  it("rejects an unknown platform", () => {
    const bad = structuredClone(validPack);
    (bad.items[0] as any).platform = "myspace";
    expect(() => parsePack(bad)).toThrow();
  });

  it("rejects an unknown template id", () => {
    const bad = structuredClone(validPack);
    (bad.items[0] as any).template = "ig-hexagon";
    expect(() => parsePack(bad)).toThrow();
  });

  it("requires alt text on every item", () => {
    const bad = structuredClone(validPack);
    (bad.items[0] as any).altText = "";
    expect(() => parsePack(bad)).toThrow();
  });

  it("requires at least one slide", () => {
    const bad = structuredClone(validPack);
    bad.items[0].slides = [];
    expect(() => parsePack(bad)).toThrow();
  });

  it("rejects a score outside 0-100", () => {
    const bad = structuredClone(validPack);
    (bad.items[0].slides[0] as any).score = 140;
    expect(() => parsePack(bad)).toThrow();
  });

  it("round-trips through JSON", () => {
    const once = parsePack(validPack);
    expect(parsePack(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });

  it("is safe-parseable for callers that want the error", () => {
    expect(contentPackSchema.safeParse({}).success).toBe(false);
  });
});

describe("slugify", () => {
  it("prefixes the date and kebabs the brief", () => {
    expect(slugify("Forced Arbitration: what it means!", new Date("2026-08-31")))
      .toBe("2026-08-31-forced-arbitration-what-it-means");
  });

  it("truncates a long brief to six words", () => {
    expect(
      slugify("one two three four five six seven eight", new Date("2026-08-31")),
    ).toBe("2026-08-31-one-two-three-four-five-six");
  });

  it("falls back to 'pack' when the brief has no usable characters", () => {
    expect(slugify("!!! ???", new Date("2026-08-31"))).toBe("2026-08-31-pack");
  });
});
