import { drawFooter, drawGrid, drawPlate, type Region } from "./primitives";
import { bandColor, type CutTokens } from "./tokens";
import type { RenderInput } from "./templates";

/** Padding scales with the smaller edge, so every format breathes the same. */
export function padFor(w: number, h: number): number {
  return Math.round(Math.min(w, h) * 0.074);
}

/**
 * Ground, grid, optional plate, footer. Every template calls this first and then
 * draws only type, so the plate can never end up over a headline.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  size: { w: number; h: number },
  input: RenderInput,
  plateRegion: Region | null,
  rightLabel?: string,
): number {
  const { tokens } = input;
  ctx.fillStyle = tokens.bg;
  ctx.fillRect(0, 0, size.w, size.h);
  drawGrid(ctx, size.w, size.h, tokens);

  if (plateRegion && input.plate) {
    drawPlate(ctx, input.plate, plateRegion, tokens, accentColor(input, tokens));
  }

  const pad = padFor(size.w, size.h);
  drawFooter(ctx, size.w, size.h, pad, tokens, rightLabel);
  return pad;
}

/** The one accent this composition is allowed. Defaults to the mark's red. */
export function accentColor(input: RenderInput, tokens: CutTokens): string {
  const named = input.slide.accent ?? input.item.plate?.accent ?? "brand";
  if (named === "brand") return tokens.brand;
  if (named === "low") return tokens.low;
  if (named === "medium") return tokens.medium;
  return tokens.high;
}

/** Severity colour for a slide that carries a score. */
export function scoreColor(input: RenderInput): string {
  return input.slide.score === undefined
    ? accentColor(input, input.tokens)
    : bandColor(input.slide.score, input.item.cut);
}
