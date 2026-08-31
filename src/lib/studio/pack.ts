import { z } from "zod";

/**
 * The ContentPack is the studio's only artifact. The Claude skill writes one and
 * /studio edits it, so the schema — not either surface — is the contract.
 *
 * Facts are inlined rather than referenced by id: a pack opened six months later
 * still shows what its numbers meant when it was drafted.
 */
export const PLATFORMS = [
  "instagram",
  "x",
  "reddit",
  "linkedin",
  "shorts",
] as const;

export const TEMPLATE_IDS = [
  "ig-post",
  "ig-portrait",
  "ig-carousel",
  "ig-story",
  "x-card",
  "x-thread-card",
  "reddit-image",
  "li-doc",
  "short-cover",
  "score-card",
  "statement",
  "big-stat",
  "compare-card",
  "li-card",
] as const;

export const factSchema = z.object({
  id: z.string().min(1),
  /** What the number counts, in lower case — read out loud after the value. */
  label: z.string().min(1),
  /** Numeric on purpose: the grounding validator compares numbers, not strings. */
  value: z.number(),
  /** The domain or clause category the number is about, when it is about one. */
  subject: z.string().nullable().default(null),
  /** How the value was obtained — a query description or a scan id. */
  source: z.string().min(1),
});

/** Teal, amber, red — plus the mark's own red. Never a fourth chroma. */
export const ACCENTS = ["low", "medium", "high", "brand"] as const;

/** One side of a compare-card: a subject and the score its document earned. */
export const compareSideSchema = z.object({
  label: z.string().min(1),
  score: z.number().int().min(0).max(100),
});

/** The type-size dial. 1 is the auto-fitted size every template shipped with. */
export const TYPE_SCALE_MIN = 0.8;
export const TYPE_SCALE_MAX = 1.4;

export const slideSchema = z.object({
  index: z.number().int().min(0),
  kicker: z.string().optional(),
  headline: z.string().min(1),
  body: z.string().optional(),
  quote: z.string().optional(),
  score: z.number().int().min(0).max(100).optional(),
  /** Exactly two sides, or absent. Only compare-card draws them. */
  compare: z.array(compareSideSchema).length(2).optional(),
  /** The one accent this slide is allowed to use. */
  accent: z.enum(ACCENTS).optional(),
  factIds: z.array(z.string()).default([]),
});

export const plateSchema = z.object({
  /** File name inside the pack's asset folder — never a path. */
  assetName: z.string().min(1),
  prompt: z.string().min(1),
  direction: z.string().min(1),
  accent: z.enum(ACCENTS).default("brand"),
});

export const contentItemSchema = z.object({
  platform: z.enum(PLATFORMS),
  template: z.enum(TEMPLATE_IDS),
  cut: z.enum(["dark", "paper"]),
  caption: z.string().min(1),
  hashtags: z.array(z.string()).default([]),
  /** Required: an export without alt text is a failed export. */
  altText: z.string().min(1),
  /** Reddit markdown body. Absent for every other platform. */
  body: z.string().optional(),
  slides: z.array(slideSchema).min(1),
  plate: plateSchema.nullable().default(null),
  /**
   * Multiplies the range the auto-fitter is allowed to pick from, so a card can
   * be made louder or quieter without any template hard-coding a size. Defaults
   * to 1, which is why packs drafted before the control existed still parse.
   */
  typeScale: z
    .number()
    .min(TYPE_SCALE_MIN)
    .max(TYPE_SCALE_MAX)
    .default(1),
});

export const contentPackSchema = z.object({
  slug: z.string().min(1),
  createdAt: z.string().min(1),
  brief: z.string().default(""),
  locale: z.enum(["en", "ar"]),
  factPackId: z.string().min(1),
  facts: z.array(factSchema).default([]),
  items: z.array(contentItemSchema).min(1),
});

export type Fact = z.infer<typeof factSchema>;
export type Slide = z.infer<typeof slideSchema>;
export type CompareSide = z.infer<typeof compareSideSchema>;
export type Plate = z.infer<typeof plateSchema>;
export type ContentItem = z.infer<typeof contentItemSchema>;
export type ContentPack = z.infer<typeof contentPackSchema>;
export type Platform = (typeof PLATFORMS)[number];
export type TemplateId = (typeof TEMPLATE_IDS)[number];

/** A pack list row — enough to render the library without loading every pack. */
export interface PackSummary {
  slug: string;
  createdAt: string;
  brief: string;
  locale: "en" | "ar";
  itemCount: number;
}

/** Throwing parse, for the places where a bad pack is a bug or a bad AI reply. */
export function parsePack(input: unknown): ContentPack {
  return contentPackSchema.parse(input);
}

/** `2026-08-31-forced-arbitration` — date first so the library sorts itself. */
export function slugify(brief: string, date: Date): string {
  const day = date.toISOString().slice(0, 10);
  const words = brief
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 6);
  return `${day}-${words.length ? words.join("-") : "pack"}`;
}
