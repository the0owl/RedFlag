import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawIgPortrait: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: pad,
    y: pad + 60,
    w: size.w - pad * 2,
    h: Math.round(size.h * 0.36),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, pad + 26);

  const width = size.w - pad * 2;
  let y = drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: plateRegion.y + plateRegion.h + 60,
      w: width,
      h: size.h * 0.24,
    },
    slide.headline,
    { max: 82, min: 40 },
  );

  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 36, 64, 4);
  y += 76;

  if (slide.body) {
    drawRule(ctx, pad, y, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 24, w: width, h: size.h - y - pad - 110 },
      slide.body,
    );
  }
};
