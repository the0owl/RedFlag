import {
  APPLICANT_KINDS,
  AUDIENCE_SIZES,
  COUNTRY_MAX,
  FOUND_US_OPTIONS,
  INTENDED_USES,
  KINDS_NEEDING_URL,
  NAME_MAX,
  NAME_MIN,
  PITCH_MAX,
  type ApplicantKind,
  type AudienceSize,
  type FoundUsOn,
  type IntendedUse,
} from "./options";

/**
 * Validation for the Pro application form.
 *
 * Returns a problem code rather than a message, like `lib/auth/errors.ts`, so
 * the text stays in the dictionaries and both locales render the same failure.
 * The order of the checks is part of the contract: the form shows one message,
 * and the tests pin which one.
 */

export type ProRequestProblem =
  | "nameInvalid"
  | "kindInvalid"
  | "urlRequired"
  | "urlInvalid"
  | "sourceInvalid"
  | "audienceInvalid"
  | "countryInvalid"
  | "useInvalid"
  | "pitchTooLong";

/** The answers as they are stored: trimmed, with blanks collapsed to null. */
export interface ProRequestAnswers {
  full_name: string;
  applicant_kind: ApplicantKind;
  profile_url: string | null;
  found_us_on: FoundUsOn;
  audience_size: AudienceSize | null;
  country: string | null;
  intended_use: IntendedUse | null;
  pitch: string | null;
}

export type ProRequestValidation =
  | { ok: true; answers: ProRequestAnswers }
  | { ok: false; problem: ProRequestProblem };

/** Trim a form value. Anything that is not a string counts as blank. */
function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isOneOf<T extends string>(
  options: readonly T[],
  value: string,
): value is T {
  return (options as readonly string[]).includes(value);
}

/**
 * Normalize a self-reported profile link, or null if it is not usable.
 *
 * A bare "sara.blog/about" is what people actually type, so a missing scheme is
 * assumed to be https rather than rejected. Everything else is a real check: the
 * scheme must be http(s) (this is what keeps `javascript:` and `data:` out of an
 * href the superadmin will click), and the host must contain a dot, which
 * rejects "localhost" and single-word typos.
 */
export function normalizeProfileUrl(raw: string): string | null {
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname.includes(".")) return null;
  if (url.hostname.startsWith(".") || url.hostname.endsWith(".")) return null;
  return url.toString().replace(/\/$/, "");
}

export function validateProRequest(
  raw: Record<string, unknown>,
): ProRequestValidation {
  const full_name = text(raw.full_name);
  if (full_name.length < NAME_MIN || full_name.length > NAME_MAX) {
    return { ok: false, problem: "nameInvalid" };
  }

  const kind = text(raw.applicant_kind);
  if (!isOneOf(APPLICANT_KINDS, kind)) {
    return { ok: false, problem: "kindInvalid" };
  }

  const rawUrl = text(raw.profile_url);
  const needsUrl = KINDS_NEEDING_URL.includes(kind);
  if (needsUrl && !rawUrl) return { ok: false, problem: "urlRequired" };
  let profile_url: string | null = null;
  if (rawUrl) {
    profile_url = normalizeProfileUrl(rawUrl);
    if (!profile_url) return { ok: false, problem: "urlInvalid" };
  }

  const source = text(raw.found_us_on);
  if (!isOneOf(FOUND_US_OPTIONS, source)) {
    return { ok: false, problem: "sourceInvalid" };
  }

  const rawAudience = text(raw.audience_size);
  if (rawAudience && !isOneOf(AUDIENCE_SIZES, rawAudience)) {
    return { ok: false, problem: "audienceInvalid" };
  }

  const country = text(raw.country);
  if (country.length > COUNTRY_MAX) {
    return { ok: false, problem: "countryInvalid" };
  }

  const rawUse = text(raw.intended_use);
  if (rawUse && !isOneOf(INTENDED_USES, rawUse)) {
    return { ok: false, problem: "useInvalid" };
  }

  const pitch = text(raw.pitch);
  if (pitch.length > PITCH_MAX) {
    return { ok: false, problem: "pitchTooLong" };
  }

  return {
    ok: true,
    answers: {
      full_name,
      applicant_kind: kind,
      profile_url,
      found_us_on: source,
      audience_size: rawAudience ? (rawAudience as AudienceSize) : null,
      country: country || null,
      intended_use: rawUse ? (rawUse as IntendedUse) : null,
      pitch: pitch || null,
    },
  };
}
