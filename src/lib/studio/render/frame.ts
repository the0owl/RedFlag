import {
  drawFooter,
  drawGrid,
  drawPlate,
  fitFontSize,
  type Region,
} from "./primitives";
import {
  bandColor,
  fontMono,
  fontSans,
  headlineTracking,
  type CutTokens,
} from "./tokens";
import type { RenderInput } from "./templates";
import { TYPE_SCALE_MAX, TYPE_SCALE_MIN } from "../pack";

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

/** The item's type dial, defaulting to 1 and never outside the slider's ends. */
export function clampTypeScale(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.min(TYPE_SCALE_MAX, Math.max(TYPE_SCALE_MIN, value));
}

/**
 * Apply the dial to an auto-fit range. Scaling up raises only the ceiling: the
 * floor is what guarantees a block cannot overflow its box, so a bigger dial
 * gives the fitter more room to reach for and never a taller worst case.
 */
export function scaledRange(
  range: { max: number; min: number },
  typeScale: number | undefined,
): { max: number; min: number } {
  const scale = clampTypeScale(typeScale);
  return {
    max: Math.round(range.max * scale),
    min: scale < 1 ? Math.round(range.min * scale) : range.min,
  };
}

/**
 * A headline set as large as fits `box`. Returns the last baseline so the caller
 * can stack a rule or body under it without hard-coding a gap.
 */
export function drawHeadlineBlock(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
  box: Region,
  text: string,
  range: { max: number; min: number } = { max: 76, min: 36 },
): number {
  const fit = fitFontSize(ctx, text, {
    ...scaledRange(range, input.item.typeScale),
    width: box.w,
    height: box.h,
    lineHeight: 1.14,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.save();
  ctx.fillStyle = input.tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  let y = box.y;
  for (const line of fit.lines) {
    y += fit.size * 1.14;
    ctx.fillText(line, box.x, y);
  }
  ctx.restore();
  return y;
}

/** Body copy: 400 weight, tracking 0, subtext colour. Never mono. */
export function drawBodyBlock(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
  box: Region,
  text: string,
): number {
  const fit = fitFontSize(ctx, text, {
    ...scaledRange({ max: 34, min: 22 }, input.item.typeScale),
    width: box.w,
    height: box.h,
    lineHeight: 1.45,
    font: (px) => fontSans(400, px, input.pack.locale),
  });
  ctx.save();
  ctx.fillStyle = input.tokens.subtext;
  ctx.font = fontSans(400, fit.size, input.pack.locale);
  let y = box.y;
  for (const line of fit.lines) {
    y += fit.size * 1.45;
    ctx.fillText(line, box.x, y);
  }
  ctx.restore();
  return y;
}

/** "03 / 07" in the footer rail — mono, because it is a compared value. */
export function drawIndex(
  ctx: CanvasRenderingContext2D,
  size: { w: number; h: number },
  pad: number,
  tokens: CutTokens,
  index: number,
  total: number,
): void {
  const label = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  ctx.save();
  ctx.font = fontMono(500, 22);
  ctx.fillStyle = tokens.subtext;
  ctx.textBaseline = "middle";
  ctx.fillText(
    label,
    size.w - pad - ctx.measureText(label).width,
    size.h - pad - 16,
  );
  ctx.restore();
}
