import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  drawIndex,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawLiDoc: TemplateDraw = (ctx, size, input) => {
  const pad = drawFrame(ctx, size, input, null);
  const { tokens, slide, item } = input;
  const width = size.w - pad * 2;
  const isCover = slide.index === 0;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 22);
  ctx.fillText(
    slide.kicker ?? (isCover ? "ITSFLAG AI" : "WHAT THE DOCUMENT SAYS"),
    pad,
    pad + 24,
  );

  let y = drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: isCover ? size.h * 0.28 : pad + 90,
      w: width,
      h: isCover ? size.h * 0.32 : size.h * 0.2,
    },
    slide.headline,
    isCover ? { max: 96, min: 48 } : { max: 64, min: 34 },
  );

  drawRule(ctx, pad, y + 34, width, tokens);
  y += 62;

  const text = slide.quote ? `“${slide.quote}”` : slide.body;
  if (text) {
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y, w: width, h: size.h - y - pad - 130 },
      text,
    );
  }
  drawIndex(ctx, size, pad, tokens, slide.index, item.slides.length);
};
