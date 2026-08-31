import type { ContentItem, ContentPack, Fact } from "./pack";
import { plateAllowed } from "./render/templates";

export interface Violation {
  code: string;
  message: string;
  itemIndex: number | null;
}

/** Numbers that are structural, not claims: years, band edges, ordinals. */
const STRUCTURAL = new Set([0, 33, 34, 66, 67, 100]);
const MAX_ORDINAL = 10;
const MAX_HASHTAGS = 8;
/** Roughly two lines of a 1080px headline at the template's largest size. */
const MAX_HEADLINE_CHARS = 70;

const LEGAL_CLAIM =
  /\b(illegal|unlawful|unenforceable|criminal|sue|lawsuit|violat(?:es|ion) of the law|breaks the law)\b/i;
const HYPE = /(!!|\?!|🚨|😱|🔥|\bSHOCKING\b|\bINSANE\b|\bmust see\b)/i;
const ARABIC = /[؀-ۿ]/;

/**
 * "9 out of 10" is a claim wearing an ordinal's clothes. The numerator of one of
 * these constructions loses the small-ordinal exemption — one violation per
 * invented ratio, naming the figure that was invented — while "3 of 7", a slide
 * counter, still passes.
 */
const RATIO = /(\d[\d,]*)\s*(?:out of|of every|in every)\s*\d[\d,]*/gi;

function ratioOffsets(text: string): Set<number> {
  const offsets = new Set<number>();
  for (const m of text.matchAll(RATIO)) {
    offsets.add((m.index ?? 0) + m[0].indexOf(m[1]));
  }
  return offsets;
}

/**
 * Every number in `text` must be a fact value, a year, a band edge or a small
 * ordinal. This is the guard that lets us name real companies: the model chooses
 * the words, never the figures.
 */
export function validateGrounding(text: string, facts: Fact[]): Violation[] {
  const allowed = new Set<number>(STRUCTURAL);
  for (const f of facts) allowed.add(f.value);

  const violations: Violation[] = [];
  const ratios = ratioOffsets(text);
  // Skip numbers glued to letters or dots (domains, versions, file names).
  const re = /(?<![A-Za-z0-9._-])(\d[\d,]*)(?![A-Za-z0-9._-])/g;
  for (const match of text.matchAll(re)) {
    const raw = match[1];
    const n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    if (allowed.has(n)) continue;
    if (n >= 1900 && n <= 2100 && raw.length === 4) continue; // a year
    if (n >= 1 && n <= MAX_ORDINAL && !ratios.has(match.index ?? -1)) {
      continue; // slide 3 of 7
    }
    violations.push({
      code: "ungrounded-number",
      message: `"${raw}" is not in the fact pack. Every figure must come from the database.`,
      itemIndex: null,
    });
  }
  return violations;
}

/** All the brand and voice rules, in one blocking pass. */
export function lintPack(pack: ContentPack): Violation[] {
  const out: Violation[] = [];
  const factIds = new Set(pack.facts.map((f) => f.id));

  pack.items.forEach((item, i) => {
    const at = (code: string, message: string) =>
      out.push({ code, message, itemIndex: i });

    const prose = [item.caption, ...item.slides.map((s) => s.headline)].join(
      "\n",
    );

    for (const v of validateGrounding(prose, pack.facts)) {
      out.push({ ...v, itemIndex: i });
    }

    if (!item.altText.trim()) {
      at("missing-alt", "Alt text is required on every rendered item.");
    }
    if (item.hashtags.length > MAX_HASHTAGS) {
      at(
        "hashtag-count",
        `${item.hashtags.length} hashtags; ${MAX_HASHTAGS} is the cap.`,
      );
    }
    for (const tag of item.hashtags) {
      if (!/^#[\p{L}\p{N}_]+$/u.test(tag)) {
        at("hashtag-format", `"${tag}" is not a single-word hashtag.`);
      }
    }
    if (LEGAL_CLAIM.test(prose)) {
      at(
        "legal-claim",
        "We report what the document says; we never call a clause illegal.",
      );
    }
    if (HYPE.test(prose)) {
      at("hype", "Calm and factual. No sirens, no double punctuation.");
    }
    for (const slide of item.slides) {
      if (slide.headline.length > MAX_HEADLINE_CHARS) {
        at(
          "headline-too-long",
          `Slide ${slide.index} headline is ${slide.headline.length} chars; ${MAX_HEADLINE_CHARS} fits.`,
        );
      }
      // A comparison draws both scores as type, so both are claims. Unlike
      // `slide.score`, which predates the fact pack, these are checked.
      for (const side of slide.compare ?? []) {
        const grounded =
          STRUCTURAL.has(side.score) ||
          pack.facts.some((f) => f.value === side.score);
        if (!grounded) {
          at(
            "ungrounded-compare",
            `Compared score ${side.score} for "${side.label}" is not in the fact pack.`,
          );
        }
      }
      for (const id of slide.factIds) {
        if (!factIds.has(id)) {
          at("unknown-fact", `Slide ${slide.index} cites unknown fact "${id}".`);
        }
      }
    }
    if (item.plate && !plateAllowed(item.template)) {
      at(
        "plate-not-allowed",
        `Template ${item.template} has no plate region — the image would cover type.`,
      );
    }
    if (pack.locale === "ar" && !ARABIC.test(prose)) {
      at(
        "locale-mismatch",
        "Arabic pack with no Arabic copy. Arabic is written, not converted.",
      );
    }
    if (countAccents(item) > 1) {
      at("two-accents", "One accent per composition. Pick teal, amber or red.");
    }
  });

  return out;
}

/**
 * Red is the mark and the high finding. A plate accent plus a severity chip in a
 * different chroma is two accents, which is one too many.
 */
function countAccents(item: ContentItem): number {
  const accents = new Set<string>();
  if (item.plate?.accent) accents.add(item.plate.accent);
  for (const slide of item.slides) {
    if (slide.accent) accents.add(slide.accent);
  }
  return accents.size;
}
