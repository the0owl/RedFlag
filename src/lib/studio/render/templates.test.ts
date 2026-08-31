import { describe, it, expect } from "vitest";
import { TEMPLATES, templatesFor, plateAllowed } from "./templates";
import { TEMPLATE_IDS, PLATFORMS } from "../pack";

describe("TEMPLATES", () => {
  it("has an entry for every declared template id, keyed by its own id", () => {
    for (const id of TEMPLATE_IDS) {
      expect(TEMPLATES[id]?.id).toBe(id);
    }
    expect(Object.keys(TEMPLATES)).toHaveLength(TEMPLATE_IDS.length);
  });

  it("ships the exact platform pixel sizes", () => {
    expect([TEMPLATES["ig-post"].w, TEMPLATES["ig-post"].h]).toEqual([
      1080, 1080,
    ]);
    expect([TEMPLATES["ig-portrait"].w, TEMPLATES["ig-portrait"].h]).toEqual([
      1080, 1350,
    ]);
    expect([TEMPLATES["ig-story"].w, TEMPLATES["ig-story"].h]).toEqual([
      1080, 1920,
    ]);
    expect([TEMPLATES["x-card"].w, TEMPLATES["x-card"].h]).toEqual([1600, 900]);
    expect([TEMPLATES["reddit-image"].w, TEMPLATES["reddit-image"].h]).toEqual([
      1200, 630,
    ]);
    expect([TEMPLATES["li-doc"].w, TEMPLATES["li-doc"].h]).toEqual([1200, 1500]);
    expect([TEMPLATES["short-cover"].w, TEMPLATES["short-cover"].h]).toEqual([
      1080, 1920,
    ]);
  });

  it("uses a platform every template can be filed under", () => {
    for (const spec of Object.values(TEMPLATES)) {
      expect(PLATFORMS).toContain(spec.platform);
    }
  });

  it("marks only the multi-slide templates as multiSlide", () => {
    const many = Object.values(TEMPLATES)
      .filter((t) => t.multiSlide)
      .map((t) => t.id)
      .sort();
    expect(many).toEqual(["ig-carousel", "li-doc", "x-thread-card"]);
  });

  it("agrees with plateAllowed", () => {
    for (const spec of Object.values(TEMPLATES)) {
      expect(spec.plate).toBe(plateAllowed(spec.id));
    }
  });

  it("lists templates per platform", () => {
    expect(templatesFor("instagram").map((t) => t.id)).toEqual([
      "ig-post",
      "ig-portrait",
      "ig-carousel",
      "ig-story",
      "score-card",
      "statement",
    ]);
    expect(templatesFor("reddit").map((t) => t.id)).toEqual(["reddit-image"]);
  });

  it("gives every template a human label", () => {
    for (const spec of Object.values(TEMPLATES)) {
      expect(spec.label.length).toBeGreaterThan(2);
    }
  });
});
