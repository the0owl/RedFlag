import { getSession } from "@/lib/auth/session";
import { getStudioStore } from "@/lib/studio/store";

export const dynamic = "force-dynamic";

/**
 * Serves a generated plate to the canvas. The same URL works under both
 * backends, so a template never knows which store drew its image.
 *
 * 404 rather than 403 for a non-superadmin: the route should not confirm that a
 * pack exists.
 */
export async function GET(
  _req: Request,
  { params }: { params: { slug: string; name: string } },
) {
  const user = await getSession();
  if (!user || user.role !== "superadmin") {
    return new Response("Not found", { status: 404 });
  }
  let asset: { bytes: Uint8Array; mime: string } | null = null;
  try {
    asset = await getStudioStore().readAsset(params.slug, params.name);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!asset) return new Response("Not found", { status: 404 });
  // slice() copies into a buffer sized exactly to the view, which is the one
  // body type every runtime here agrees on.
  const body = asset.bytes.slice().buffer as ArrayBuffer;
  return new Response(body, {
    headers: {
      "content-type": asset.mime,
      "cache-control": "private, max-age=3600",
      "content-disposition": "inline",
    },
  });
}
