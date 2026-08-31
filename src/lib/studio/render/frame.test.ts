import { describe, it, expect } from "vitest";
import { clampTypeScale, drawBodyBlock, drawHeadlineBlock } from "./frame";
import { CUTS } from "./tokens";
import type { RenderInput } from "./templates";
import type { ContentItem, ContentPack, Slide } from "../pack";

/**
 * A stub 2D context: every glyph is 10px wide at 100px font size, scaling
 * linearly, and every drawing call is a no-op. `fonts` records what was set so a
 * test can read back the size the auto-fitter settled on.
 */
function stubCtx() {
  let size = 100;
  const fonts: number[] = [];
  const ctx = {
    fonts,
    letterSpacing: "0px",
    fillStyle: "",
    get font() {
      return `${size}px X`;
    },
    set font(v: string) {
      size = Number(/(\d+(?:\.\d+)?)px/.exec(v)?.[1] ?? 100);
      fonts.push(size);
    },
    measureText(text: string) {
      return { width: text.length * (size / 10) };
    },
    save() {},
    restore() {},
    fillText() {},
  };
  return ctx as unknown as CanvasRenderingContext2D & { fonts: number[] };
}

const TEXT = "They can change the terms at any time without telling you";

function inputWith(typeScale: number): RenderInput {
  const slide = { index: 0, headline: TEXT, factIds: [] } as Slide;
  const item = {
    platform: "instagram",
    template: "ig-post",
    cut: "dark",
    caption: TEXT,
    hashtags: [],
    altText: TEXT,
    slides: [slide],
    plate: null,
    typeScale,
  } as ContentItem;
  return {
    pack: {
      slug: "s",
      createdAt: "2026-08-31T00:00:00.000Z",
      brief: "",
      locale: "en",
      factPackId: "fp",
      facts: [],
      items: [item],
    } as ContentPack,
    item,
    slide,
    tokens: CUTS.dark,
    plate: null,
  };
}

/** The size the block actually painted at is the last font it set. */
function paintedSize(
  draw: (ctx: CanvasRenderingContext2D, input: RenderInput) => void,
  typeScale: number,
): number {
  const ctx = stubCtx();
  draw(ctx, inputWith(typeScale));
  return ctx.fonts[ctx.fonts.length - 1];
}

const BOX = { x: 0, y: 0, w: 800, h: 400 };

describe("clampTypeScale", () => {
  it("passes an in-range scale through", () => {
    expect(clampTypeScale(1.2)).toBe(1.2);
  });

  it("clamps to the slider's ends", () => {
    expect(clampTypeScale(0.1)).toBe(0.8);
    expect(clampTypeScale(9)).toBe(1.4);
  });

  it("treats a missing or unusable value as 1", () => {
    expect(clampTypeScale(undefined)).toBe(1);
    expect(clampTypeScale(Number.NaN)).toBe(1);
  });
});

describe("drawHeadlineBlock with typeScale", () => {
  const headline = (scale: number) =>
    paintedSize(
      (ctx, input) => drawHeadlineBlock(ctx, input, BOX, TEXT, {
        max: 76,
        min: 36,
      }),
      scale,
    );

  it("sets smaller type at 0.8 than at 1.4", () => {
    expect(headline(0.8)).toBeLessThan(headline(1.4));
  });

  it("scales up above the unscaled size", () => {
    expect(headline(1.4)).toBeGreaterThan(headline(1));
  });

  it("scales down below the unscaled size", () => {
    expect(headline(0.8)).toBeLessThan(headline(1));
  });

  it("stays inside the box at every scale", () => {
    for (const scale of [0.8, 1, 1.2, 1.4]) {
      const ctx = stubCtx();
      const lastBaseline = drawHeadlineBlock(
        ctx,
        inputWith(scale),
        BOX,
        TEXT,
        { max: 76, min: 36 },
      );
      expect(lastBaseline).toBeLessThanOrEqual(BOX.y + BOX.h);
    }
  });
});

describe("drawBodyBlock with typeScale", () => {
  const body = (scale: number) =>
    paintedSize((ctx, input) => drawBodyBlock(ctx, input, BOX, TEXT), scale);

  it("follows the same scale as the headline", () => {
    expect(body(0.8)).toBeLessThan(body(1.4));
  });
});
