import { fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { accentColor, drawFrame, padFor } from "../frame";
import type { TemplateDraw } from "../templates";

export const drawShortCover: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  drawFrame(ctx, size, input, { x: 0, y: 0, w: size.w, h: size.h });
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 28);
  ctx.fillText(
    slide.kicker ?? "NOBODY READS THE TERMS",
    size.w / 2,
    size.h * 0.3,
  );

  const fit = fitFontSize(ctx, slide.headline, {
    max: 140,
    min: 60,
    width,
    height: size.h * 0.3,
    lineHeight: 1.08,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  const top = size.h * 0.42;
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, size.w / 2, top + (i + 1) * fit.size * 1.08);
  });
  ctx.letterSpacing = "0px";

  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(
    size.w / 2 - 32,
    top + fit.lines.length * fit.size * 1.08 + 50,
    64,
    4,
  );
  ctx.restore();
};
