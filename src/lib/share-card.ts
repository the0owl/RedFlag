import { getDb } from "@/lib/db";
import { APP_URL } from "@/lib/env";
import type { Scan } from "@/lib/types";

/**
 * Find the scan a share card should render.
 *
 * Both image routes run on the Edge runtime because @vercel/og's Node build
 * cannot start on Windows (see the font note in `lib/share-image.tsx`). An Edge
 * isolate has its own module registry, so when the database is the in-memory
 * mock it sees an empty store and every card silently degrades to the brand-only
 * fallback: a real scan comes back as an apparently blank image.
 *
 * So: try the direct lookup first, which is the only path taken once Supabase is
 * configured, and fall back to the sibling Node route that shares the server's
 * memory. The fallback costs one local request and only fires when the direct
 * lookup found nothing.
 */
export async function resolveScanForCard(id: string): Promise<Scan | null> {
  const direct = await getDb().getScanById(id);
  if (direct) return direct;

  try {
    const res = await fetch(`${APP_URL}/api/scans/${encodeURIComponent(id)}/card`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as Scan;
  } catch {
    // The id really is unknown, or the app is unreachable from this isolate.
    // Either way the caller renders its fallback card rather than a 500.
    return null;
  }
}
