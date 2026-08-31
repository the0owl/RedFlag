import { describe, it, expect } from "vitest";
import { IMAGE_DIRECTIONS, buildImagePrompt, sizeForTemplate } from "./image";

describe("IMAGE_DIRECTIONS", () => {
  it("ships the ten directions from the spec, with unique ids", () => {
    expect(IMAGE_DIRECTIONS.map((d) => d.id)).toEqual([
      "document-macro",
      "fine-print-wall",
      "paper-texture",
      "screen-glow",
      "terms-scroll",
      "architecture-dusk",
      "signature-line",
      "checkbox-macro",
      "halftone-sky",
      "redaction",
    ]);
    expect(new Set(IMAGE_DIRECTIONS.map((d) => d.id)).size).toBe(10);
  });
});

describe("buildImagePrompt", () => {
  it("includes the direction's subject", () => {
    expect(buildImagePrompt("checkbox-macro")).toContain("checkbox");
  });

  it("always forbids text, logos and people", () => {
    for (const d of IMAGE_DIRECTIONS) {
      const p = buildImagePrompt(d.id).toLowerCase();
      expect(p).toContain("no text");
      expect(p).toContain("no logo");
      expect(p).toContain("no people");
    }
  });

  it("asks for a desaturated near-monochrome image", () => {
    // The renderer duotones it anyway; a saturated source fights the scrim.
    expect(buildImagePrompt("halftone-sky")).toMatch(/monochrome|desaturated/i);
  });

  it("appends a caller subject without dropping the direction", () => {
    const p = buildImagePrompt("paper-texture", "a torn contract edge");
    expect(p).toContain("a torn contract edge");
    expect(p).toContain("no text");
  });

  it("throws on an unknown direction", () => {
    expect(() => buildImagePrompt("nope")).toThrow(/unknown direction/i);
  });
});

describe("sizeForTemplate", () => {
  it("picks portrait, landscape or square from the template's aspect", () => {
    expect(sizeForTemplate("ig-story")).toBe("1024x1792");
    expect(sizeForTemplate("x-card")).toBe("1792x1024");
    expect(sizeForTemplate("ig-post")).toBe("1024x1024");
  });
});
