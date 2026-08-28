import { getDb } from "@/lib/db";
import { CARD_SIZE, scanCardImage } from "@/lib/share-image";

// Runs on the Edge runtime — the idiomatic target for OG image generation, and
// it also sidesteps a @vercel/og bug: the library's Node build loads its default
// font with `path.join` on a file:// URL, which mangles to ".\\file:\\C:\\…" on
// Windows and 500s in local dev. The Edge build loads that font via
// `fetch(new URL(...))` instead, which resolves correctly on every platform.
export const runtime = "edge";
export const dynamic = "force-dynamic";

export const alt = "RedFlag AI scan result";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function OgImage({ params }: { params: { id: string } }) {
  return scanCardImage(await getDb().getScanById(params.id));
}
