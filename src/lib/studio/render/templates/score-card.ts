import { riskLevelFromScore } from "@/lib/types";
import { drawChip, drawDial, drawRule } from "../primitives";
import { fontMono } from "../tokens";
import { drawFrame, drawHeadlineBlock, scoreColor } from "../frame";
import type { TemplateDraw } from "../templates";

const BAND_LABEL = {
  low: "LOW RISK",
  medium: "MEDIUM RISK",
  high: "HIGH RISK",
} as const;

export const drawScoreCard: TemplateDraw = (ctx, size, input) => {
  const { tokens, slide, item } = input;
  const pad = drawFrame(ctx, size, input, null, item.platform.toUpperCase());
  const score = slide.score ?? 0;
  const color = scoreColor(input);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "TOXICITY SCORE", pad, pad + 24);

  const cx = size.w / 2;
  const cy = size.h * 0.42;
  const r = Math.min(size.w, size.h) * 0.21;
  drawDial(ctx, cx, cy, r, score, color, tokens);

  ctx.textAlign = "center";
  ctx.fillStyle = tokens.fg;
  ctx.font = fontMono(500, r * 0.95);
  ctx.textBaseline = "middle";
  ctx.fillText(String(score), cx, cy + 2);
  ctx.font = fontMono(500, r * 0.2);
  ctx.fillStyle = tokens.subtext;
  ctx.fillText("/ 100", cx, cy + r * 0.62);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const label = BAND_LABEL[riskLevelFromScore(score)];
  ctx.font = fontMono(500, 26);
  const chipW = ctx.measureText(label).width + 26 * 1.7;
  drawChip(ctx, cx - chipW / 2, cy + r + 40, label, color, "#FFFFFF");

  drawRule(ctx, pad, size.h - pad - 150, size.w - pad * 2, tokens);

  drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: size.h - pad - 110,
      w: size.w - pad * 2,
      h: 130,
    },
    slide.headline,
    { max: 58, min: 30 },
  );
};
