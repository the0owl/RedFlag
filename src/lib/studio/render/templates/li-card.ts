import { drawChip, drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
  scoreColor,
} from "../frame";
import type { TemplateDraw } from "../templates";

/**
 * LinkedIn's single image: a landscape card whose plate is confined to the left
 * third, so the type column has a hard edge to sit against and the plate can
 * never end up behind a headline. The only plate-capable LinkedIn format — the
 * document is a type-only carousel.
 */
export const drawLiCard: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateW = Math.round(size.w * 0.3);
  const plateRegion = {
    x: pad,
    y: pad,
    w: plateW,
    h: size.h - pad * 2 - 60,
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;

  const x = pad + plateW + 40;
  const width = size.w - pad - x;

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 20);
  ctx.fillText(slide.kicker ?? "WHAT THE TERMS SAY", x, pad + 20);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x, y: pad + 52, w: width, h: size.h * 0.34 },
    slide.headline,
    { max: 58, min: 28 },
  );

  if (slide.score !== undefined) {
    drawChip(
      ctx,
      x,
      y + 20,
      `SCORE ${slide.score} / 100`,
      scoreColor(input),
      "#FFFFFF",
      20,
    );
    y += 34;
  }

  if (slide.body) {
    drawRule(ctx, x, y + 36, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      {
        x,
        y: y + 52,
        w: width,
        h: plateRegion.y + plateRegion.h - (y + 52),
      },
      slide.body,
    );
  }
};
