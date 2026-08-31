import { fontMono } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

/**
 * The top and bottom 260px are platform furniture. Nothing but the plate may
 * enter them — the footer rail drawFrame draws is decoration an overlay may
 * cover, which is deliberate for this cut. Do not move type there.
 */
const SAFE_TOP = 260;
const SAFE_BOTTOM = 260;

export const drawIgStory: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: 0,
    y: 0,
    w: size.w,
    h: Math.round(size.h * 0.52),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 26);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, SAFE_TOP + 30);

  const y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: size.h * 0.5, w: width, h: size.h * 0.24 },
    slide.headline,
    { max: 96, min: 46 },
  );
  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 44, 64, 4);

  if (slide.body) {
    drawBodyBlock(
      ctx,
      input,
      {
        x: pad,
        y: y + 90,
        w: width,
        h: size.h - SAFE_BOTTOM - (y + 90) - 40,
      },
      slide.body,
    );
  }
};
