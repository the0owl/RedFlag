import { isSupabaseConfigured, hasServiceRole } from "@/lib/env";
import type { ContentPack, PackSummary } from "./pack";
import { FileStudioStore } from "./store-file";
import { SupabaseStudioStore } from "./store-supabase";

/**
 * Where packs and their generated plates live.
 *
 * Two backends because the studio has two front doors: the deployed site (whose
 * filesystem is read-only at runtime) and a local browser. With real Supabase
 * env both resolve to the same table, so a pack drafted locally shows up on the
 * deployed studio and the other way round.
 */
export interface StudioStore {
  listPacks(): Promise<PackSummary[]>;
  getPack(slug: string): Promise<ContentPack | null>;
  savePack(pack: ContentPack): Promise<void>;
  deletePack(slug: string): Promise<void>;
  /** Returns the URL the renderer should load the plate from. */
  putAsset(slug: string, name: string, bytes: Uint8Array): Promise<string>;
  readAsset(
    slug: string,
    name: string,
  ): Promise<{ bytes: Uint8Array; mime: string } | null>;
}

/** Slugs and asset names are path segments. Keep them boring. */
export function assertSafeSegment(value: string, what: string): void {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value) || value.includes("..")) {
    throw new Error(`invalid ${what}: ${value}`);
  }
}

let cached: StudioStore | null = null;

/** Same selection rule as getDb(), so the two never disagree. */
export function getStudioStore(): StudioStore {
  if (cached) return cached;
  cached =
    isSupabaseConfigured() && hasServiceRole()
      ? new SupabaseStudioStore()
      : new FileStudioStore();
  return cached;
}
