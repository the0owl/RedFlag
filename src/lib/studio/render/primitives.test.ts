import { describe, it, expect } from "vitest";
import { wrapText, fitFontSize } from "./primitives";

/**
 * A stub 2D context: every glyph is 10px wide at 100px font size, scaling
 * linearly. Enough to test wrapping and fitting without a real canvas.
 */
function stubCtx() {
  let size = 100;
  return {
    get font() {
      return `${size}px X`;
    },
    set font(v: string) {
      size = Number(/(\d+(?:\.\d+)?)px/.exec(v)?.[1] ?? 100);
    },
    measureText(text: string) {
      return { width: text.length * (size / 10) };
    },
  } as unknown as CanvasRenderingContext2D;
}

describe("wrapText", () => {
  it("returns one line when the text fits", () => {
    expect(wrapText(stubCtx(), "abc def", 1000)).toEqual(["abc def"]);
  });

  it("breaks on spaces, never mid-word", () => {
    // 10px per char at font size 100 → "abcd" is 40px.
    const lines = wrapText(stubCtx(), "abcd efgh ijkl", 90);
    expect(lines).toEqual(["abcd efgh", "ijkl"]);
  });

  it("keeps a word that cannot fit on its own line", () => {
    expect(wrapText(stubCtx(), "abcdefghijklmnop", 50)).toEqual([
      "abcdefghijklmnop",
    ]);
  });

  it("honours an explicit newline", () => {
    expect(wrapText(stubCtx(), "abc\ndef", 1000)).toEqual(["abc", "def"]);
  });

  it("collapses runs of whitespace", () => {
    expect(wrapText(stubCtx(), "abc   def", 1000)).toEqual(["abc def"]);
  });
});

describe("fitFontSize", () => {
  it("returns the requested size when the text already fits", () => {
    const fit = fitFontSize(stubCtx(), "abcd", {
      max: 100,
      min: 40,
      width: 1000,
      height: 1000,
      lineHeight: 1.1,
      font: (px) => `${px}px X`,
    });
    expect(fit.size).toBe(100);
    expect(fit.lines).toEqual(["abcd"]);
  });

  it("shrinks until the block fits the box", () => {
    const fit = fitFontSize(stubCtx(), "abcdefghij abcdefghij", {
      max: 100,
      min: 10,
      width: 100,
      height: 120,
      lineHeight: 1.1,
      font: (px) => `${px}px X`,
    });
    expect(fit.size).toBeLessThan(100);
    expect(fit.lines.length * fit.size * 1.1).toBeLessThanOrEqual(120);
  });

  it("never goes below the minimum, even if it overflows", () => {
    const fit = fitFontSize(stubCtx(), "abcdefghij".repeat(20), {
      max: 100,
      min: 24,
      width: 100,
      height: 100,
      lineHeight: 1.1,
      font: (px) => `${px}px X`,
    });
    expect(fit.size).toBe(24);
  });
});
