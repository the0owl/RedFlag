import { drawRule, fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { accentColor, drawFrame, padFor } from "../frame";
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

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, pad + 24);

  const top = plateRegion.y + plateRegion.h + 56;
  const fit = fitFontSize(ctx, slide.headline, {
    max: 76,
    min: 38,
    width: size.w - pad * 2,
    height: size.h * 0.24,
    lineHeight: 1.14,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, pad, top + (i + 1) * fit.size * 1.14);
  });
  ctx.letterSpacing = "0px";

  let y = top + fit.lines.length * fit.size * 1.14 + 34;
  if (slide.body) {
    drawRule(ctx, pad, y, size.w - pad * 2, tokens);
    y += 40;
    const body = fitFontSize(ctx, slide.body, {
      max: 32,
      min: 24,
      width: size.w - pad * 2,
      height: size.h - y - pad - 90,
      lineHeight: 1.45,
      font: (px) => fontSans(400, px, input.pack.locale),
    });
    ctx.fillStyle = tokens.subtext;
    ctx.font = fontSans(400, body.size, input.pack.locale);
    body.lines.forEach((line, i) => {
      ctx.fillText(line, pad, y + (i + 1) * body.size * 1.45);
    });
  } else {
    ctx.fillStyle = accentColor(input, tokens);
    ctx.fillRect(pad, y, 64, 4);
  }
};
