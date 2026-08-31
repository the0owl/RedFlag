import { RADIUS, fontMono, type CutTokens } from "./tokens";

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Greedy wrap on whitespace. Never breaks a word: a headline is not a paragraph. */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

export interface FitOpts {
  max: number;
  min: number;
  width: number;
  height: number;
  lineHeight: number;
  font: (px: number) => string;
}

/**
 * Largest font size at which `text` wraps inside the box. Steps down by 2px:
 * the templates are fixed-size, so the loop is bounded and cheap, and stepping
 * beats binary search because the caller wants the wrapped lines back too.
 *
 * Both dimensions count. A single unbreakable word — a long domain — cannot be
 * wrapped narrower, so height alone would call it a fit while it ran off the
 * edge; the width check is what forces it down to the minimum instead.
 */
export function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: FitOpts,
): { size: number; lines: string[] } {
  let size = opts.max;
  let lines: string[] = [];
  while (size >= opts.min) {
    ctx.font = opts.font(size);
    lines = wrapText(ctx, text, opts.width);
    const fitsHeight = lines.length * size * opts.lineHeight <= opts.height;
    const fitsWidth = lines.every(
      (line) => ctx.measureText(line).width <= opts.width,
    );
    if (fitsHeight && fitsWidth) {
      return { size, lines };
    }
    size -= 2;
  }
  ctx.font = opts.font(opts.min);
  return { size: opts.min, lines: wrapText(ctx, text, opts.width) };
}

/** A rounded rectangle path. Radii come from the one radius scale. */
export function roundRect(
  ctx: CanvasRenderingContext2D,
  r: Region,
  radius: number,
): void {
  const rr = Math.min(radius, r.w / 2, r.h / 2);
  ctx.beginPath();
  ctx.moveTo(r.x + rr, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rr);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rr);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rr);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rr);
  ctx.closePath();
}

/**
 * A 1px hairline that fades at both ends — the app's .rule-x. Groups things
 * without wrapping them in a box.
 */
export function drawRule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  tokens: CutTokens,
): void {
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, "transparent");
  grad.addColorStop(0.12, tokens.hairline);
  grad.addColorStop(0.88, tokens.hairline);
  grad.addColorStop(1, "transparent");
  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, 1);
  ctx.restore();
}

/**
 * The mark, drawn from the 32-unit grid in brand/BRAND-GUIDELINES.md §2:
 * staff 3.4 × 26 with fully rounded caps, pennant 16.6 × 16.4 top-weighted,
 * 5u swallowtail with a softened apex. `size` is the grid's edge in pixels.
 */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tokens: CutTokens,
): void {
  const u = size / 32;
  ctx.save();
  ctx.translate(x, y);

  // Staff: ink on paper, paper on ink — never red.
  const staffW = 3.4 * u;
  ctx.fillStyle = tokens.fg;
  roundRect(ctx, { x: 3 * u, y: 3 * u, w: staffW, h: 26 * u }, staffW / 2);
  ctx.fill();

  // Pennant: always Flag Red for the cut.
  const left = 3 * u + staffW;
  const top = 3.6 * u;
  const right = left + 16.6 * u;
  const bottom = top + 16.4 * u;
  const notch = 5 * u;
  ctx.fillStyle = tokens.brand;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right - notch, (top + bottom) / 2);
  ctx.quadraticCurveTo(
    right - notch + 0.6 * u,
    (top + bottom) / 2,
    right,
    bottom,
  );
  ctx.lineTo(left, bottom);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * The score dial. dash = score / 100 × 2πr — the same arithmetic the social
 * templates document, so a rendered card and a hand-edited SVG agree.
 */
export function drawDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  score: number,
  color: string,
  tokens: CutTokens,
): void {
  const width = Math.max(8, r * 0.09);
  ctx.save();
  ctx.lineWidth = width;
  ctx.lineCap = "butt";

  ctx.strokeStyle = tokens.muted;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(
    cx,
    cy,
    r,
    -Math.PI / 2,
    -Math.PI / 2 + (Math.max(0, Math.min(100, score)) / 100) * Math.PI * 2,
  );
  ctx.stroke();
  ctx.restore();
}

/** A full-pill chip. Filled chips carry white text — the palette guarantees AA. */
export function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  fill: string,
  fg: string,
  px = 26,
): number {
  ctx.save();
  ctx.font = fontMono(500, px);
  const padX = px * 0.85;
  const h = px * 1.9;
  const w = ctx.measureText(label).width + padX * 2;
  roundRect(ctx, { x, y, w, h }, h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + padX, y + h / 2 + 1);
  ctx.restore();
  return w;
}

/**
 * A generated image, disciplined into the system: greyscaled, multiplied to the
 * ink hue, one accent screened over it, capped at 55% and finished with a scrim
 * so type stays legible. A plate can never introduce a fourth chroma, and it
 * never carries text — the templates draw all type themselves.
 */
export function drawPlate(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  region: Region,
  tokens: CutTokens,
  accent: string,
): void {
  ctx.save();
  roundRect(ctx, region, RADIUS.surface);
  ctx.clip();

  ctx.globalAlpha = 0.55;
  ctx.filter = "grayscale(1) contrast(1.08)";
  ctx.drawImage(image, region.x, region.y, region.w, region.h);
  ctx.filter = "none";

  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = tokens.fg;
  ctx.fillRect(region.x, region.y, region.w, region.h);

  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = accent;
  ctx.fillRect(region.x, region.y, region.w, region.h);

  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  const scrim = ctx.createLinearGradient(
    region.x,
    region.y,
    region.x,
    region.y + region.h,
  );
  scrim.addColorStop(0, hexA(tokens.bg, 0.72));
  scrim.addColorStop(0.55, hexA(tokens.bg, 0.28));
  scrim.addColorStop(1, hexA(tokens.bg, 0.72));
  ctx.fillStyle = scrim;
  ctx.fillRect(region.x, region.y, region.w, region.h);
  ctx.restore();
}

/** Grid furniture: 40px, felt not read. */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tokens: CutTokens,
): void {
  ctx.save();
  ctx.strokeStyle = hexA(tokens.fg, 0.045);
  ctx.lineWidth = 1;
  for (let x = 40; x < w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 40; y < h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** The footer rail: mark, ITSFLAG.COM, and an optional right-hand label. */
export function drawFooter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  tokens: CutTokens,
  rightLabel?: string,
): void {
  const y = h - pad - 30;
  drawMark(ctx, pad, y - 4, 34, tokens);
  ctx.save();
  ctx.font = fontMono(500, 22);
  ctx.fillStyle = tokens.subtext;
  ctx.textBaseline = "middle";
  ctx.fillText("ITSFLAG.COM", pad + 48, y + 14);
  if (rightLabel) {
    const width = ctx.measureText(rightLabel).width;
    ctx.fillText(rightLabel, w - pad - width, y + 14);
  }
  ctx.restore();
}

/** #RRGGBB → rgba(), so tokens can be used at partial opacity. */
export function hexA(hex: string, alpha: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
