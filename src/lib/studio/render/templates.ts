import type { TemplateId } from "../pack";

/** Templates whose layout reserves a region a generated plate may occupy. */
const PLATE_REGIONS = new Set<TemplateId>([
  "ig-post",
  "ig-portrait",
  "ig-story",
  "x-card",
  "reddit-image",
  "short-cover",
]);

export function plateAllowed(template: TemplateId): boolean {
  return PLATE_REGIONS.has(template);
}
