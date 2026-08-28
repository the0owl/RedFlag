import { CARD_SIZE, scanCardImage } from "@/lib/share-image";

// Edge for the same reason as the scan card: @vercel/og's Node build cannot
// start on Windows. See the font note in `lib/share-image.tsx`.
export const runtime = "edge";

export const alt = "ItsFlag AI · Read the fine print, instantly.";
export const size = CARD_SIZE;
export const contentType = "image/png";

/**
 * Link preview for the site itself.
 *
 * Reuses the scan card's own brand-only state by passing no scan, so the
 * homepage preview and a share card that could not resolve its scan are the
 * same image, drawn by the same code.
 */
export default async function OgImage() {
  return scanCardImage(null);
}
