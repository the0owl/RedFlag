import { generateImage, resolveImageConfig } from "@/lib/ai/image";
import type { Plate, TemplateId } from "./pack";
import { getStudioStore } from "./store";
import { buildImagePrompt, sizeForTemplate } from "./prompts/image";
import { plateAllowed } from "./render/templates";

/**
 * Generate one plate and store it beside its pack.
 *
 * The provider comes from admin settings only — there is no env fallback for the
 * image model, so an unconfigured studio fails with a message that points at the
 * admin card rather than silently producing nothing.
 */
export async function generatePlate(opts: {
  slug: string;
  index: number;
  template: TemplateId;
  direction: string;
  subject?: string;
  accent?: Plate["accent"];
}): Promise<Plate> {
  if (!plateAllowed(opts.template)) {
    throw new Error(`plate_not_allowed: ${opts.template}`);
  }
  const config = await resolveImageConfig();
  if (!config) throw new Error("plate_no_provider");

  const prompt = buildImagePrompt(opts.direction, opts.subject);
  const bytes = await generateImage(
    config,
    prompt,
    sizeForTemplate(opts.template),
  );
  const assetName = `plate-${opts.index}.png`;
  await getStudioStore().putAsset(opts.slug, assetName, bytes);

  return {
    assetName,
    prompt,
    direction: opts.direction,
    accent: opts.accent ?? "brand",
  };
}
