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

export const drawRedditImage: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: pad,
    y: Math.round(size.h * 0.62),
    w: size.w - pad * 2,
    h: Math.round(size.h * 0.24),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 20);
  ctx.fillText(slide.kicker ?? "WE READ THE TERMS", pad, pad + 20);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 56, w: width, h: size.h * 0.28 },
    slide.headline,
    { max: 62, min: 30 },
  );

  if (slide.score !== undefined) {
    drawChip(
      ctx,
      pad,
      y + 22,
      `SCORE ${slide.score} / 100`,
      scoreColor(input),
      "#FFFFFF",
      20,
    );
    y += 34;
  }
  if (slide.body) {
    drawRule(ctx, pad, y + 40, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 56, w: width, h: plateRegion.y - (y + 56) - 20 },
      slide.body,
    );
  }
};
