import { drawDial, drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  drawIndex,
  scoreColor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawXThreadCard: TemplateDraw = (ctx, size, input) => {
  const pad = drawFrame(ctx, size, input, null);
  const { tokens, slide, item } = input;
  const score = slide.score;
  const dialR = 120;
  const colW =
    score === undefined ? size.w - pad * 2 : size.w - pad * 3 - dialR * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 22);
  ctx.fillText(slide.kicker ?? "THREAD", pad, pad + 24);

  const y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 70, w: colW, h: size.h * 0.34 },
    slide.headline,
    { max: 72, min: 34 },
  );

  if (slide.body) {
    drawRule(ctx, pad, y + 34, colW, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 56, w: colW, h: size.h - y - pad - 150 },
      slide.body,
    );
  }

  if (score !== undefined) {
    const cx = size.w - pad - dialR;
    const cy = size.h / 2;
    drawDial(ctx, cx, cy, dialR, score, scoreColor(input), tokens);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = tokens.fg;
    ctx.font = fontMono(500, dialR * 0.9);
    ctx.fillText(String(score), cx, cy + 2);
    ctx.restore();
  }

  drawIndex(ctx, size, pad, tokens, slide.index, item.slides.length);
};
