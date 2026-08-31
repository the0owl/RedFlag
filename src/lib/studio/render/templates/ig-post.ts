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

export const drawIgPost: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: pad,
    y: pad + 56,
    w: size.w - pad * 2,
    h: Math.round(size.h * 0.4),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, pad + 24);

  let y = drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: plateRegion.y + plateRegion.h + 56,
      w: width,
      h: size.h * 0.24,
    },
    slide.headline,
    { max: 76, min: 38 },
  );

  y += 34;
  if (slide.body) {
    drawRule(ctx, pad, y, width, tokens);
    y += 40;
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y, w: width, h: size.h - y - pad - 90 },
      slide.body,
    );
  } else {
    ctx.fillStyle = accentColor(input, tokens);
    ctx.fillRect(pad, y, 64, 4);
  }
};
