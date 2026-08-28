import { getDb } from "@/lib/db";
import { prettyDomain } from "@/lib/utils";
import { scanCardImage } from "@/lib/share-image";
import { scanImageFilename } from "@/lib/share";

// Edge for the same reason as the sibling `opengraph-image` route — see the
// note there about @vercel/og's font loading on Windows.
export const runtime = "edge";
export const dynamic = "force-dynamic";

/**
 * The scan card as a downloadable PNG, served from a stable public URL so the
 * client's "Save as image" action doesn't have to depend on Next's internal
 * `opengraph-image` path. Readable by anyone who can read `/scan/[id]` itself,
 * which is public by design.
 */
export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const scan = await getDb().getScanById(params.id);
  const image = await scanCardImage(scan);

  const name = scan
    ? scanImageFilename(prettyDomain(scan.base_url) || scan.base_url, scan.toxicity_score)
    : "redflag-scan.png";

  const headers = new Headers(image.headers);
  headers.set("Content-Disposition", `attachment; filename="${name}"`);
  // A scan row never changes once written, so its card is safe to cache hard.
  // The not-found fallback is not — the id could become valid at any time.
  headers.set(
    "Cache-Control",
    scan ? "public, max-age=31536000, immutable" : "no-store",
  );

  return new Response(image.body, { status: image.status, headers });
}
