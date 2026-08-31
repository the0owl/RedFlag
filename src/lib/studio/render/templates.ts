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
import { drawIgPortrait } from "./templates/ig-portrait";
import { drawIgCarousel } from "./templates/ig-carousel";
import { drawIgStory } from "./templates/ig-story";
import { drawXCard } from "./templates/x-card";
import { drawXThreadCard } from "./templates/x-thread-card";
import { drawRedditImage } from "./templates/reddit-image";
import { drawLiDoc } from "./templates/li-doc";
import { drawShortCover } from "./templates/short-cover";
import { drawBigStat } from "./templates/big-stat";
import { drawCompareCard } from "./templates/compare-card";
import { drawLiCard } from "./templates/li-card";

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
  "ig-portrait": {
    id: "ig-portrait",
    platform: "instagram",
    label: "Portrait post",
    w: 1080,
    h: 1350,
    multiSlide: false,
    plate: true,
    draw: drawIgPortrait,
  },
  "ig-carousel": {
    id: "ig-carousel",
    platform: "instagram",
    label: "Carousel",
    w: 1080,
    h: 1350,
    multiSlide: true,
    plate: false,
    draw: drawIgCarousel,
  },
  "ig-story": {
    id: "ig-story",
    platform: "instagram",
    label: "Story",
    w: 1080,
    h: 1920,
    multiSlide: false,
    plate: true,
    draw: drawIgStory,
  },
  "x-card": {
    id: "x-card",
    platform: "x",
    label: "X card",
    w: 1600,
    h: 900,
    multiSlide: false,
    plate: true,
    draw: drawXCard,
  },
  "x-thread-card": {
    id: "x-thread-card",
    platform: "x",
    label: "X thread",
    w: 1600,
    h: 900,
    multiSlide: true,
    plate: false,
    draw: drawXThreadCard,
  },
  "reddit-image": {
    id: "reddit-image",
    platform: "reddit",
    label: "Reddit image",
    w: 1200,
    h: 630,
    multiSlide: false,
    plate: true,
    draw: drawRedditImage,
  },
  "li-doc": {
    id: "li-doc",
    platform: "linkedin",
    label: "LinkedIn document",
    w: 1200,
    h: 1500,
    multiSlide: true,
    plate: false,
    draw: drawLiDoc,
  },
  "short-cover": {
    id: "short-cover",
    platform: "shorts",
    label: "Shorts cover",
    w: 1080,
    h: 1920,
    multiSlide: false,
    plate: true,
    draw: drawShortCover,
  },
  "big-stat": {
    id: "big-stat",
    platform: "instagram",
    label: "Big stat",
    w: 1080,
    h: 1350,
    multiSlide: false,
    plate: false,
    draw: drawBigStat,
  },
  "compare-card": {
    id: "compare-card",
    platform: "instagram",
    label: "Comparison",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: false,
    draw: drawCompareCard,
  },
  "li-card": {
    id: "li-card",
    platform: "linkedin",
    label: "LinkedIn card",
    w: 1200,
    h: 627,
    multiSlide: false,
    plate: true,
    draw: drawLiCard,
  },
};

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
  "big-stat",
  "compare-card",
  "x-card",
  "x-thread-card",
  "reddit-image",
  "li-doc",
  "li-card",
  "short-cover",
];

export function templatesFor(platform: Platform): TemplateSpec[] {
  return PLATFORM_ORDER.map((id) => TEMPLATES[id]).filter(
    (spec) => spec && spec.platform === platform,
  );
}
