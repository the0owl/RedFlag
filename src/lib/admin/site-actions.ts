"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import type { SiteCsvProblem } from "./csv";
import {
  normalizeSiteEntry,
  prepareSiteImport,
  type SiteEntryProblem,
  type SkippedRow,
} from "./site-entry";

/**
 * Server actions for the admin site registry (`/admin/sites`).
 *
 * The form actions return state rather than redirecting: a rejected URL should
 * leave the admin's typing on screen next to the reason, and an import report
 * ("12 added, 3 updated, 2 skipped on lines 7 and 19") is too much to smuggle
 * through query parameters. Errors are returned as codes the client maps to
 * dictionary text, so messages stay translatable.
 */

/** A rejected CSV upload, beyond the problems the parser itself reports. */
export type ImportProblem = SiteCsvProblem | "noFile" | "tooLarge" | "failed";

export interface SiteFormState {
  error?: SiteEntryProblem | "failed";
  /** Set on success so the client can clear the add form. */
  saved?: boolean;
}

export interface ImportState {
  error?: ImportProblem;
  report?: {
    added: number;
    updated: number;
    skipped: SkippedRow[];
  };
}

/**
 * Uploads larger than this are refused. The registry is a hand-curated list of
 * sites; a file this big is a wrong-file mistake, and reading it into memory to
 * find out would be the actual harm.
 */
const MAX_CSV_BYTES = 2 * 1024 * 1024;

/**
 * Create or update one site. An `id` in the form means "edit that row"; without
 * one this is an insert. Either way the write is an upsert keyed on the derived
 * domain, so re-adding an existing site edits it instead of duplicating it.
 */
export async function saveSiteEntry(
  _prev: SiteFormState,
  formData: FormData,
): Promise<SiteFormState> {
  await requireSuperadmin();

  const normalized = normalizeSiteEntry({
    name: String(formData.get("name") ?? ""),
    siteUrl: String(formData.get("site_url") ?? ""),
    tosUrl: String(formData.get("tos_url") ?? ""),
  });
  if (!normalized.ok) return { error: normalized.problem };

  try {
    await getDb().upsertSiteEntry(normalized.value);
  } catch (err) {
    console.error("[admin/sites] save failed:", errMsg(err));
    return { error: "failed" };
  }

  revalidatePath("/admin/sites");
  return { saved: true };
}

/** Remove one site. The curated in-repo fallback still applies afterwards. */
export async function removeSiteEntry(id: string): Promise<void> {
  await requireSuperadmin();
  if (!id) return;
  await getDb().deleteSiteEntry(id);
  revalidatePath("/admin/sites");
}

/**
 * Import a CSV of sites. Valid rows are written even when others are rejected,
 * and the skipped ones come back with line numbers — a hundred-row export with
 * two typos should import ninety-eight sites, not fail.
 */
export async function importSiteCsv(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  await requireSuperadmin();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "noFile" };
  if (file.size > MAX_CSV_BYTES) return { error: "tooLarge" };

  let text: string;
  try {
    text = await file.text();
  } catch (err) {
    console.error("[admin/sites] csv read failed:", errMsg(err));
    return { error: "failed" };
  }

  const prepared = prepareSiteImport(text);
  if (!prepared.ok) return { error: prepared.problem };

  try {
    const summary = await getDb().upsertSiteEntries(prepared.entries);
    revalidatePath("/admin/sites");
    return { report: { ...summary, skipped: prepared.skipped } };
  } catch (err) {
    console.error("[admin/sites] csv import failed:", errMsg(err));
    return { error: "failed" };
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
