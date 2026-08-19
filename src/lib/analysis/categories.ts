// Fixed category taxonomy for detected traps. A stable key per category is
// what lets the multi-pass consensus vote across runs (see analysis/ai.ts) and
// what the results overview groups by. Human labels are localized in the i18n
// dictionaries (dict.categories); this module only deals in keys.

export const CATEGORY_KEYS = [
  "data-sharing",
  "tracking",
  "content-license",
  "arbitration",
  "class-action-waiver",
  "billing",
  "terms-changes",
  "data-retention",
  "liability",
  "other",
] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export function isCategoryKey(value: string): value is CategoryKey {
  return (CATEGORY_KEYS as readonly string[]).includes(value);
}

/**
 * Coerce a model-supplied category (ideally already one of our keys, but
 * possibly loose free text like "Data Sharing" or "Dispute Resolution") into a
 * known CategoryKey. Falls back to "other" so a stray label never breaks voting.
 */
export function normalizeCategory(raw: string): CategoryKey {
  const slug = raw.trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (isCategoryKey(slug)) return slug;

  const t = raw.toLowerCase();
  if (/class[-\s]?action|collective\s+action/.test(t)) return "class-action-waiver";
  if (/arbitrat|dispute|jury|waive.*(sue|court)|governing\s+law/.test(t))
    return "arbitration";
  if (/track|cookie|analytics|pixel|fingerprint|beacon/.test(t)) return "tracking";
  if (/licen[cs]|your\s+content|intellectual\s+property|user\s+content/.test(t))
    return "content-license";
  if (/bill|subscri|renew|refund|charg|payment|fee|pricing|invoice/.test(t))
    return "billing";
  if (/chang|modif|amend|revise|update.*(terms|policy)/.test(t))
    return "terms-changes";
  if (/reten|delet|keep.*data|store.*data|retain/.test(t)) return "data-retention";
  if (/liab|warrant|disclaim|indemnif|damages|as[-\s]is/.test(t)) return "liability";
  if (/shar|third[-\s]?part|sell.*data|advertis|affiliate|partner/.test(t))
    return "data-sharing";
  return "other";
}

/**
 * Localized, human-readable label for a stored category. Known keys resolve via
 * the dictionary; unknown values (older scans that stored free-text categories)
 * fall back to the raw string so historical results still read correctly.
 */
export function categoryLabel(
  category: string,
  categories: Record<string, string>,
): string {
  return categories[category] ?? category;
}
