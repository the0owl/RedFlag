import { TEMPLATES } from "../render/templates";
import type { TemplateId } from "../pack";

export interface ImageDirection {
  id: string;
  label: string;
  /** The subject clause, dropped into the shared preamble. */
  subject: string;
}

/**
 * Ten directions, and only ten. A plate is atmosphere behind type, so every
 * subject is a surface, a texture or a room — never an illustration of an idea,
 * never an icon, never a metaphor a viewer has to decode.
 */
export const IMAGE_DIRECTIONS: readonly ImageDirection[] = [
  {
    id: "document-macro",
    label: "Document macro",
    subject:
      "an extreme close-up of a printed legal document at a shallow angle, paper fibres visible, lines of type reduced to grey rhythm",
  },
  {
    id: "fine-print-wall",
    label: "Fine-print wall",
    subject:
      "a wall of dense printed columns receding out of focus, the texture of small type rather than readable words",
  },
  {
    id: "paper-texture",
    label: "Paper texture",
    subject:
      "a sheet of heavy uncoated paper lit from one side, a single soft fold shadow crossing it",
  },
  {
    id: "screen-glow",
    label: "Screen glow",
    subject:
      "the glow of an unlit room lit only by an off-frame screen, dust in the air, a hard edge of light on a desk",
  },
  {
    id: "terms-scroll",
    label: "Terms scroll",
    subject:
      "a long continuous roll of printed paper falling away from the camera, curling at the far end",
  },
  {
    id: "architecture-dusk",
    label: "Architecture at dusk",
    subject:
      "a flat modernist façade at dusk, one grid of windows, no signage, sky just past sunset",
  },
  {
    id: "signature-line",
    label: "Signature line",
    subject:
      "an empty signature line on a contract, macro, the ruled line running out of focus, a pen resting out of frame",
  },
  {
    id: "checkbox-macro",
    label: "Checkbox macro",
    subject:
      "a macro of a single printed checkbox on a form, unchecked, paper grain filling the frame",
  },
  {
    id: "halftone-sky",
    label: "Halftone sky",
    subject:
      "an overcast sky rendered as coarse newspaper halftone dots, nothing else in frame",
  },
  {
    id: "redaction",
    label: "Redaction",
    subject:
      "a printed page with several lines struck out by solid black bars, macro, the remaining type out of focus",
  },
];

/**
 * The shared preamble and the negative clause. `drawPlate` desaturates, duotones
 * and scrims whatever comes back, so a saturated or text-bearing source is not a
 * stylistic disagreement — it is an unusable plate.
 */
const PREAMBLE = [
  "Editorial photograph for a legal-transparency product.",
  "Near-monochrome and desaturated, one soft light source, calm and precise,",
  "generous empty space, shallow depth of field, fine film grain.",
  "Composition: the subject occupies the outer third; the centre stays quiet and",
  "even in tone so type can sit over it.",
].join(" ");

const NEGATIVE = [
  "Absolutely no text, no words, no letters, no numbers, no captions,",
  "no logo, no watermark, no signage, no UI, no charts.",
  "No people, no faces, no hands.",
  "No gavels, scales, columns or wax seals. No sirens, skulls or hazard tape.",
  "No sparkles, orbs, neural meshes or startup gradients.",
  "No saturated colour, no neon, no rainbow.",
].join(" ");

export function buildImagePrompt(
  directionId: string,
  subject?: string,
): string {
  const direction = IMAGE_DIRECTIONS.find((d) => d.id === directionId);
  if (!direction) throw new Error(`unknown direction: ${directionId}`);
  return [
    PREAMBLE,
    `Subject: ${direction.subject}${subject ? `. ${subject}` : ""}.`,
    NEGATIVE,
  ].join("\n");
}

/** Match the plate's aspect to the template so drawPlate never has to crop hard. */
export function sizeForTemplate(
  template: TemplateId,
): "1024x1024" | "1024x1792" | "1792x1024" {
  const spec = TEMPLATES[template];
  if (!spec) return "1024x1024";
  const ratio = spec.w / spec.h;
  if (ratio > 1.2) return "1792x1024";
  if (ratio < 0.85) return "1024x1792";
  return "1024x1024";
}
