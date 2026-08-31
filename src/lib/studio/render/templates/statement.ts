import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawStatement: TemplateDraw = (ctx, size, input) => {
  const { tokens, slide } = input;
  const pad = drawFrame(ctx, size, input, null);
  const accent = accentColor(input, tokens);

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "WHAT IT SAYS", pad, pad + 24);

  // The accent is one 4px stub against the quote, not a red word in the type.
  ctx.fillStyle = accent;
  ctx.fillRect(pad, pad + 70, 64, 4);

  const width = size.w - pad * 2;
  const y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 150, w: width, h: size.h * 0.46 },
    slide.quote ?? slide.headline,
    { max: 92, min: 40 },
  );

  if (slide.body) {
    const ruleY = y + 48;
    drawRule(ctx, pad, ruleY, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: ruleY + 40, w: width, h: 140 },
      slide.body,
    );
  }
};
