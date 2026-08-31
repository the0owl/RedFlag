import { drawDial, drawRule, fitFontSize } from "../primitives";
import { bandColor, fontMono, fontSans } from "../tokens";
import { drawFrame, drawHeadlineBlock, scaledRange } from "../frame";
import type { RenderInput, TemplateDraw } from "../templates";

/**
 * Two subjects, one hairline between them. Both sides are drawn from the same
 * code at the same size — a wider label may shrink its own line but never its
 * neighbour's dial.
 *
 * Only the worse side is coloured. One chroma per composition is the rule, and
 * two severity hues in one frame would be two; the comparison is carried by arc
 * length and the numeral instead.
 */
function drawSide(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
  col: { x: number; y: number; w: number },
  side: { label: string; score: number },
  color: string,
): void {
  const { tokens, item } = input;
  const cx = col.x + col.w / 2;
  const r = col.w * 0.3;
  const cy = col.y + r + 20;

  drawDial(ctx, cx, cy, r, side.score, color, tokens);

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = tokens.fg;
  ctx.font = fontMono(500, r * 0.82);
  ctx.fillText(String(side.score), cx, cy + 2);
  ctx.restore();

  const fit = fitFontSize(ctx, side.label, {
    ...scaledRange({ max: 46, min: 24 }, item.typeScale),
    width: col.w,
    height: 120,
    lineHeight: 1.2,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  let y = cy + r + 44;
  for (const line of fit.lines) {
    y += fit.size * 1.2;
    ctx.fillText(line, cx, y);
  }
  ctx.restore();
}

export const drawCompareCard: TemplateDraw = (ctx, size, input) => {
  const { tokens, slide } = input;
  const pad = drawFrame(ctx, size, input, null);
  const width = size.w - pad * 2;

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "SIDE BY SIDE", pad, pad + 24);

  if (slide.compare) {
    const top = pad + 96;
    const bottom = size.h - pad - 250;
    const mid = size.w / 2;

    // The split is a hairline, not a box: the two sides are one comparison.
    ctx.save();
    ctx.fillStyle = tokens.hairline;
    ctx.fillRect(mid, top, 1, bottom - top);
    ctx.restore();

    const [left, right] = slide.compare;
    const worse = right.score > left.score ? 1 : 0;
    const colW = (width - 80) / 2;
    drawSide(
      ctx,
      input,
      { x: pad, y: top, w: colW },
      left,
      worse === 0 ? bandColor(left.score, input.item.cut) : tokens.subtext,
    );
    drawSide(
      ctx,
      input,
      { x: mid + 40, y: top, w: colW },
      right,
      worse === 1 ? bandColor(right.score, input.item.cut) : tokens.subtext,
    );
  }

  drawRule(ctx, pad, size.h - pad - 210, width, tokens);
  drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: size.h - pad - 180, w: width, h: 140 },
    slide.headline,
    { max: 56, min: 28 },
  );
};
