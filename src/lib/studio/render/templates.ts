import type {
  Platform,
  TemplateId,
  ContentItem,
  ContentPack,
  Slide,
} from "../pack";
import type { CutTokens } from "./tokens";
import { drawScoreCard } from "./templates/score-card";
import { drawStatement } from "./templates/statement";
import { drawIgPost } from "./templates/ig-post";
// Task 10 adds: ig-portrait, ig-carousel, ig-story, x-card, x-thread-card,
// reddit-image, li-doc, short-cover.

export interface RenderInput {
  pack: ContentPack;
  item: ContentItem;
  slide: Slide;
  tokens: CutTokens;
  /** Loaded plate bitmap, or null when the item has none. */
  plate: CanvasImageSource | null;
}

export type TemplateDraw = (
  ctx: CanvasRenderingContext2D,
  size: { w: number; h: number },
  input: RenderInput,
) => void;

export interface TemplateSpec {
  id: TemplateId;
  platform: Platform;
  label: string;
  w: number;
  h: number;
  /** True when the template renders one image per slide. */
  multiSlide: boolean;
  plate: boolean;
  draw: TemplateDraw;
}

export const TEMPLATES: Record<TemplateId, TemplateSpec> = {
  "ig-post": {
    id: "ig-post",
    platform: "instagram",
    label: "Square post",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: true,
    draw: drawIgPost,
  },
  "score-card": {
    id: "score-card",
    platform: "instagram",
    label: "Score card",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: false,
    draw: drawScoreCard,
  },
  statement: {
    id: "statement",
    platform: "instagram",
    label: "Statement",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: false,
    draw: drawStatement,
  },
  // …eight more in Task 10
} as Record<TemplateId, TemplateSpec>;

/** Templates whose layout reserves a region a generated plate may occupy. */
export function plateAllowed(template: TemplateId): boolean {
  return TEMPLATES[template]?.plate === true;
}

/** Registry order is the order the studio's picker shows. */
const PLATFORM_ORDER: TemplateId[] = [
  "ig-post",
  "ig-portrait",
  "ig-carousel",
  "ig-story",
  "score-card",
  "statement",
  "x-card",
  "x-thread-card",
  "reddit-image",
  "li-doc",
  "short-cover",
];

export function templatesFor(platform: Platform): TemplateSpec[] {
  return PLATFORM_ORDER.map((id) => TEMPLATES[id]).filter(
    (spec) => spec && spec.platform === platform,
  );
}
