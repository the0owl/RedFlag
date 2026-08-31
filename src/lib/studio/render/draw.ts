import type { ContentPack } from "../pack";
import { CUTS } from "./tokens";
import { TEMPLATES } from "./templates";

/** Plate bitmaps are fetched once per URL per page load. */
const plateCache = new Map<string, Promise<HTMLImageElement>>();

function loadPlate(url: string): Promise<HTMLImageElement> {
  let pending = plateCache.get(url);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`plate_load_failed: ${url}`));
      img.src = url;
    });
    plateCache.set(url, pending);
  }
  return pending;
}

/**
 * Draw one slide of one item at full pixel size. The preview scales the canvas
 * down with CSS, so preview and export are the same pixels — the export is just
 * `canvas.toBlob` on the result.
 */
export async function drawItem(
  canvas: HTMLCanvasElement,
  pack: ContentPack,
  itemIndex: number,
  slideIndex: number,
): Promise<void> {
  const item = pack.items[itemIndex];
  if (!item) throw new Error(`no item ${itemIndex}`);
  const slide = item.slides[Math.min(slideIndex, item.slides.length - 1)];
  const spec = TEMPLATES[item.template];

  canvas.width = spec.w;
  canvas.height = spec.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_2d_context");

  let plate: HTMLImageElement | null = null;
  if (item.plate && spec.plate) {
    try {
      plate = await loadPlate(
        `/studio/asset/${pack.slug}/${item.plate.assetName}`,
      );
    } catch {
      // A missing plate must not blank the card — draw the type-only layout.
      plate = null;
    }
  }

  ctx.clearRect(0, 0, spec.w, spec.h);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.direction = pack.locale === "ar" ? "rtl" : "ltr";
  spec.draw(
    ctx,
    { w: spec.w, h: spec.h },
    {
      pack,
      item,
      slide,
      tokens: CUTS[item.cut],
      plate,
    },
  );
}
