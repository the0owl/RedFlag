import { drawRule, fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { accentColor, drawFrame } from "../frame";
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

  const box = { w: size.w - pad * 2, h: size.h * 0.46 };
  const fit = fitFontSize(ctx, slide.quote ?? slide.headline, {
    max: 92,
    min: 40,
    width: box.w,
    height: box.h,
    lineHeight: 1.14,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  const top = pad + 150;
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, pad, top + (i + 1) * fit.size * 1.14);
  });
  ctx.letterSpacing = "0px";

  if (slide.body) {
    const ruleY = top + fit.lines.length * fit.size * 1.14 + 48;
    drawRule(ctx, pad, ruleY, box.w, tokens);
    const body = fitFontSize(ctx, slide.body, {
      max: 34,
      min: 24,
      width: box.w,
      height: 140,
      lineHeight: 1.42,
      font: (px) => fontSans(400, px, input.pack.locale),
    });
    ctx.fillStyle = tokens.subtext;
    ctx.font = fontSans(400, body.size, input.pack.locale);
    body.lines.forEach((line, i) => {
      ctx.fillText(line, pad, ruleY + 40 + (i + 1) * body.size * 1.42);
    });
  }
};
