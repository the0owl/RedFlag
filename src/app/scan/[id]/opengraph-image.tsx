import { CARD_SIZE, scanCardImage } from "@/lib/share-image";
import { resolveScanForCard } from "@/lib/share-card";

// Runs on the Edge runtime: the idiomatic target for OG image generation, and
// also the only one @vercel/og can start in on Windows (its Node build resolves
// its default font through `path.join` on a file:// URL and throws). The cost is
// that this isolate cannot see an in-process scan store, which is what
// `resolveScanForCard` exists to work around.
export const runtime = "edge";
export const dynamic = "force-dynamic";

export const alt = "ItsFlag AI scan result";
export const size = CARD_SIZE;
export const contentType = "image/png";

export default async function OgImage({ params }: { params: { id: string } }) {
  return scanCardImage(await resolveScanForCard(params.id));
}
