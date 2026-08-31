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

export const drawXCard: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const colW = Math.round((size.w - pad * 3) * 0.56);
  const plateRegion = {
    x: pad * 2 + colW,
    y: pad,
    w: size.w - (pad * 3 + colW),
    h: size.h - pad * 2,
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 22);
  ctx.fillText(slide.kicker ?? "ITSFLAG READ IT", pad, pad + 24);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 70, w: colW, h: size.h * 0.38 },
    slide.headline,
    { max: 78, min: 38 },
  );
  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 34, 56, 4);
  y += 72;

  if (slide.body) {
    drawRule(ctx, pad, y, colW, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 22, w: colW, h: size.h - y - pad - 110 },
      slide.body,
    );
  }
};
