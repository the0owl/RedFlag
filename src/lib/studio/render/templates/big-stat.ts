import { drawRule, fitFontSize } from "../primitives";
import { fontMono, fontSans } from "../tokens";
import {
  accentColor,
  drawFrame,
  drawHeadlineBlock,
  scaledRange,
} from "../frame";
import type { RenderInput, TemplateDraw } from "../templates";

/**
 * One number, set as large as the frame allows. The figure is never composed
 * here: it is read from the first fact the slide cites, or from the slide's own
 * score, so a big-stat card cannot show a number the fact pack has not seen.
 */
function figureFor(input: RenderInput): { value: string; label: string } | null {
  const { pack, slide } = input;
  const cited = slide.factIds
    .map((id) => pack.facts.find((f) => f.id === id))
    .find(Boolean);
  if (cited) {
    return { value: String(cited.value), label: cited.label.toUpperCase() };
  }
  if (slide.score !== undefined) {
    return { value: String(slide.score), label: "TOXICITY SCORE / 100" };
  }
  return null;
}

export const drawBigStat: TemplateDraw = (ctx, size, input) => {
  const { tokens, slide } = input;
  const pad = drawFrame(ctx, size, input, null);
  const width = size.w - pad * 2;
  const accent = accentColor(input, tokens);
  const figure = figureFor(input);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "THE NUMBER", pad, pad + 24);

  ctx.fillStyle = accent;
  ctx.fillRect(pad, pad + 66, 64, 4);

  let y = pad + 120;
  if (figure) {
    // Mono, because it is a compared value, and fitted to the full column so a
    // three-digit count reads as loud as a two-digit score.
    const fit = fitFontSize(ctx, figure.value, {
      ...scaledRange({ max: 460, min: 180 }, input.item.typeScale),
      width,
      height: size.h * 0.42,
      lineHeight: 1,
      font: (px) => fontMono(500, px),
    });
    ctx.save();
    ctx.fillStyle = tokens.fg;
    ctx.font = fontMono(500, fit.size);
    ctx.textBaseline = "alphabetic";
    y += fit.size * 0.78;
    ctx.fillText(figure.value, pad, y);
    ctx.restore();

    y += 46;
    const labelFit = fitFontSize(ctx, figure.label, {
      ...scaledRange({ max: 40, min: 24 }, input.item.typeScale),
      width,
      height: 120,
      lineHeight: 1.24,
      font: (px) => fontSans(500, px, input.pack.locale),
    });
    ctx.save();
    ctx.fillStyle = tokens.subtext;
    ctx.font = fontSans(500, labelFit.size, input.pack.locale);
    for (const line of labelFit.lines) {
      y += labelFit.size * 1.24;
      ctx.fillText(line, pad, y);
    }
    ctx.restore();
  }

  // The consequence, under a rule, always in the same place — the headline is
  // what the number means, and it reads last.
  drawRule(ctx, pad, size.h - pad - 300, width, tokens);
  drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: size.h - pad - 270, w: width, h: 220 },
    slide.headline,
    { max: 62, min: 32 },
  );
};
