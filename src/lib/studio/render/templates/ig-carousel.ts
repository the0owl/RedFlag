import { drawRule } from "../primitives";
import { fontMono, fontSans } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  drawIndex,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawIgCarousel: TemplateDraw = (ctx, size, input) => {
  const pad = drawFrame(ctx, size, input, null);
  const { tokens, slide, item } = input;
  const width = size.w - pad * 2;
  const isCover = slide.index === 0;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(
    slide.kicker ??
      (isCover
        ? "SWIPE"
        : `${String(slide.index).padStart(2, "0")} — WHAT IT SAYS`),
    pad,
    pad + 26,
  );

  let y = drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: isCover ? size.h * 0.24 : pad + 110,
      w: width,
      h: isCover ? size.h * 0.4 : size.h * 0.3,
    },
    slide.headline,
    isCover ? { max: 108, min: 52 } : { max: 72, min: 36 },
  );

  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 40, 64, 4);
  y += 84;

  if (slide.quote) {
    drawRule(ctx, pad, y, width, tokens);
    y += 28;
    ctx.save();
    ctx.fillStyle = tokens.muted;
    ctx.fillRect(pad, y, width, 8);
    ctx.restore();
    y = drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 20, w: width, h: size.h * 0.22 },
      `“${slide.quote}”`,
    );
  }
  if (slide.body) {
    drawRule(ctx, pad, y + 30, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 54, w: width, h: size.h - y - pad - 160 },
      slide.body,
    );
  }
  if (isCover) {
    ctx.font = fontSans(500, 28, input.pack.locale);
    ctx.fillStyle = tokens.subtext;
    ctx.fillText("Swipe →", pad, size.h - pad - 90);
  }
  drawIndex(ctx, size, pad, tokens, slide.index, item.slides.length);
};
