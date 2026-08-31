/**
 * The option lists behind the Pro application form.
 *
 * One source for three consumers: the form's <select> elements, the validator,
 * and the dictionary label maps. Adding an option here makes tsc demand a label
 * for it in both dictionaries, which is the point.
 */

export const APPLICANT_KINDS = [
  "person",
  "developer",
  "founder",
  "influencer",
  "blogger",
  "other",
] as const;
export type ApplicantKind = (typeof APPLICANT_KINDS)[number];

/**
 * Roles that must supply a link. These are the claims worth checking: an
 * influencer or blogger is asking for Pro on the strength of an audience, and
 * "other" is asking on the strength of something only they can point at.
 */
export const KINDS_NEEDING_URL: readonly ApplicantKind[] = [
  "influencer",
  "blogger",
  "other",
];

export const FOUND_US_OPTIONS = [
  "instagram",
  "x",
  "reddit",
  "tiktok",
  "youtube",
  "friend",
  "search",
  "other",
] as const;
export type FoundUsOn = (typeof FOUND_US_OPTIONS)[number];

export const AUDIENCE_SIZES = [
  "none",
  "under_1k",
  "1k_10k",
  "10k_100k",
  "over_100k",
] as const;
export type AudienceSize = (typeof AUDIENCE_SIZES)[number];

export const INTENDED_USES = [
  "personal",
  "client_work",
  "content",
  "research",
] as const;
export type IntendedUse = (typeof INTENDED_USES)[number];

export const NAME_MIN = 2;
export const NAME_MAX = 80;
export const COUNTRY_MAX = 56; // longest country name in common use
export const PITCH_MAX = 300;
