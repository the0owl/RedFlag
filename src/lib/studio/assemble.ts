import type { Locale } from "@/lib/types";
import {
  parsePack,
  slugify,
  type ContentItem,
  type ContentPack,
  type Fact,
} from "./pack";

/** Pure assembly, so the shape of a pack is testable without a provider. */
export function assemblePack(input: {
  brief: string;
  locale: Locale;
  facts: Fact[];
  factPackId: string;
  items: ContentItem[];
  now: Date;
}): ContentPack {
  return parsePack({
    slug: slugify(input.brief, input.now),
    createdAt: input.now.toISOString(),
    brief: input.brief,
    locale: input.locale,
    factPackId: input.factPackId,
    facts: input.facts,
    items: input.items,
  });
}
