"use server";

import { requireSuperadmin } from "@/lib/auth/session";
import type { Locale } from "@/lib/types";
import { buildFactPack } from "./facts";
import { draftItems, type DraftTarget } from "./copy";
import { generatePlate } from "./plate";
import { lintPack, type Violation } from "./validate";
import { getStudioStore } from "./store";
import { assemblePack } from "./assemble";
import { parsePack, type ContentPack, type Plate } from "./pack";

/**
 * `DraftResult` is a type-only export, which a `"use server"` module allows —
 * only *values* have to be async functions there.
 */
export interface DraftResult {
  pack: ContentPack;
  /** Non-blocking on draft; blocking on save. */
  violations: Violation[];
}

/**
 * Build the fact pack, draft copy for every target, assemble and lint. Does not
 * save: the studio shows the draft with its violations first, and the save is
 * the gate.
 */
export async function draftPack(input: {
  brief: string;
  locale: Locale;
  targets: DraftTarget[];
  scanId?: string;
}): Promise<DraftResult> {
  await requireSuperadmin();
  if (input.targets.length === 0) throw new Error("draft_no_targets");
  const factPack = await buildFactPack({ scanId: input.scanId });
  const items = await draftItems({
    brief: input.brief,
    locale: input.locale,
    facts: factPack.facts,
    targets: input.targets,
  });
  const pack = assemblePack({
    brief: input.brief,
    locale: input.locale,
    facts: factPack.facts,
    factPackId: factPack.id,
    items,
    now: new Date(),
  });
  return { pack, violations: lintPack(pack) };
}

/** The blocking gate: a pack with violations is never written. */
export async function savePackAction(
  input: unknown,
): Promise<
  { ok: true; slug: string } | { ok: false; violations: Violation[] }
> {
  await requireSuperadmin();
  const pack = parsePack(input);
  const violations = lintPack(pack);
  if (violations.length > 0) return { ok: false, violations };
  await getStudioStore().savePack(pack);
  return { ok: true, slug: pack.slug };
}

/** Generate a plate for one item and persist the updated pack. */
export async function addPlateAction(input: {
  slug: string;
  itemIndex: number;
  direction: string;
  subject?: string;
  accent?: Plate["accent"];
}): Promise<ContentPack> {
  await requireSuperadmin();
  const store = getStudioStore();
  const pack = await store.getPack(input.slug);
  if (!pack) throw new Error("plate_no_pack");
  const item = pack.items[input.itemIndex];
  if (!item) throw new Error("plate_no_item");

  item.plate = await generatePlate({
    slug: pack.slug,
    index: input.itemIndex,
    template: item.template,
    direction: input.direction,
    subject: input.subject,
    accent: input.accent,
  });
  const next = parsePack(pack);
  await store.savePack(next);
  return next;
}

/** Redraft one item in place, keeping every other item untouched. */
export async function regenerateItemAction(input: {
  slug: string;
  itemIndex: number;
  brief?: string;
}): Promise<ContentPack> {
  await requireSuperadmin();
  const store = getStudioStore();
  const pack = await store.getPack(input.slug);
  if (!pack) throw new Error("regen_no_pack");
  const item = pack.items[input.itemIndex];
  if (!item) throw new Error("regen_no_item");

  const [fresh] = await draftItems({
    brief: input.brief?.trim() || pack.brief,
    locale: pack.locale,
    // The stored facts, not new ones: a redraft must stay consistent with its
    // siblings, and the pack's numbers are already inlined.
    facts: pack.facts,
    targets: [
      {
        platform: item.platform,
        template: item.template,
        cut: item.cut,
        slideCount: item.slides.length,
      },
    ],
  });
  pack.items[input.itemIndex] = { ...fresh, plate: item.plate };
  const next = parsePack(pack);
  await store.savePack(next);
  return next;
}

export async function deletePackAction(slug: string): Promise<void> {
  await requireSuperadmin();
  await getStudioStore().deletePack(slug);
}

export async function listPacksAction() {
  await requireSuperadmin();
  return getStudioStore().listPacks();
}
