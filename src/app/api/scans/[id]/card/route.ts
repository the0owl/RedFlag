import { getDb } from "@/lib/db";

// Node.js runtime deliberately: this route exists precisely because the Edge
// isolate that renders the share card cannot see an in-process scan store.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Minimal scan payload for the share-card renderer.
 *
 * The card is drawn on the Edge runtime (a @vercel/og constraint, see
 * `lib/share-image.tsx`), and an Edge isolate has its own module registry, so in
 * mock mode it looks the scan up in an empty in-memory store. This route runs in
 * the same process as the rest of the app, so the lookup is real, and the image
 * routes fall back to it when their own lookup comes back empty.
 *
 * Exposes nothing that `/scan/[id]` does not already publish to anyone with the
 * link, which is the whole point of a shareable result.
 */
export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const scan = await getDb().getScanById(params.id);
  if (!scan) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  return Response.json(scan, {
    headers: { "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
