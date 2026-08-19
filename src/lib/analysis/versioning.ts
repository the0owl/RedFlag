import { createHash } from "node:crypto";

// Version detection for cached scans. Two independent signals:
//   1. An "effective / last updated" date parsed from the document (precise but
//      not always present).
//   2. A content hash of the normalized text (always available, but flips on any
//      wording change, even trivial ones).
// The engine prefers the date when both a cached and a current date exist, and
// falls back to the hash otherwise. See `isUnchanged`.

export interface VersionInfo {
  /** Normalized YYYY-MM-DD, or null when no labeled date could be parsed. */
  effectiveDate: string | null;
  /** SHA-256 of the normalized document text. */
  contentHash: string;
}

// --- digit normalization -----------------------------------------------------

// Arabic-Indic (U+0660–0669) and Extended Arabic-Indic / Persian (U+06F0–06F9)
// digits → ASCII, so numeric dates in Arabic documents parse too.
function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
    return String(code - 0x06f0);
  });
}

// --- month tables ------------------------------------------------------------

// Lowercased month name → month number. Covers English (full + abbreviations),
// Arabic Gregorian transliterations (يناير …) and Levantine/Iraqi names
// (كانون الثاني …). Multi-word Arabic names must appear here verbatim.
const MONTHS: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
  // Arabic — Gregorian transliteration
  "يناير": 1, "فبراير": 2, "مارس": 3, "أبريل": 4, "ابريل": 4, "مايو": 5,
  "يونيو": 6, "يوليو": 7, "أغسطس": 8, "اغسطس": 8, "سبتمبر": 9,
  "أكتوبر": 10, "اكتوبر": 10, "نوفمبر": 11, "ديسمبر": 12,
  // Arabic — Levantine / Iraqi
  "كانون الثاني": 1, "شباط": 2, "آذار": 3, "اذار": 3, "نيسان": 4,
  "أيار": 5, "ايار": 5, "حزيران": 6, "تموز": 7, "آب": 8, "اب": 8,
  "أيلول": 9, "ايلول": 9, "تشرين الأول": 10, "تشرين الاول": 10,
  "تشرين الثاني": 11, "كانون الأول": 12, "كانون الاول": 12,
};

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Longest names first so "تشرين الأول" wins over a hypothetical prefix, and
// "sept" over "sep".
const MONTH_ALT = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .map(escapeRe)
  .join("|");

// --- date sub-patterns -------------------------------------------------------

const MONTH = `(?:${MONTH_ALT})`;
const ISO = String.raw`\d{4}-\d{2}-\d{2}`;
const MONTH_D_Y = `${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}`; // July 30, 2026
const D_MONTH_Y = `\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\s+\\d{4}`; // 1 January 2025
const MONTH_Y = `${MONTH}\\s+\\d{4}`; // January 2025
const NUMERIC = String.raw`\d{1,2}[/.]\d{1,2}[/.]\d{4}`; // 15/01/2025 or 1.15.2025

// Order matters: most specific first. MONTH_D_Y and D_MONTH_Y before MONTH_Y so
// the day isn't dropped; ISO before NUMERIC.
const DATE_ALT = `(?:${ISO}|${MONTH_D_Y}|${D_MONTH_Y}|${MONTH_Y}|${NUMERIC})`;

// --- label + date regex ------------------------------------------------------

// Recognized "version" labels. English uses \b anchoring; Arabic labels are
// listed literally (Arabic script has no case and \b is unreliable there).
const EN_LABEL = String.raw`\b(?:effective(?:\s+date)?|last\s+(?:updated|revised|modified|amended)|updated|revised|modified|amended|in\s+effect)`;
const AR_LABEL = [
  "آخر تحديث", "آخر تعديل", "تاريخ السريان", "تاريخ النفاذ",
  "يسري اعتبارًا", "يسري اعتبارا", "ساري المفعول", "تم التحديث",
].map(escapeRe).join("|");
const LABEL = `(?:${EN_LABEL}|${AR_LABEL})`;

// Optional glue between a label and its date: punctuation and/or a small set of
// prepositions (English + Arabic "من" / "اعتبارًا من").
const CONNECTOR = String.raw`\s*(?::|[-–—])?\s*(?:on|as\s+of|from|of|اعتبارًا\s+من|اعتبارا\s+من|من)?\s*`;

const LABELED_DATE = new RegExp(`${LABEL}${CONNECTOR}(${DATE_ALT})`, "gi");
const BARE_DATE = new RegExp(DATE_ALT, "gi");

// --- parsing a single date token → YYYY-MM-DD --------------------------------

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function monthFromName(raw: string): number | null {
  const key = raw.trim().toLowerCase();
  return MONTHS[key] ?? null;
}

function buildDate(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || y < 1970 || y > 2100) return null;
  const feb = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
  const daysInMonth = [31, feb, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (d > daysInMonth) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Parse a single already-extracted date token into YYYY-MM-DD, or null if it
 * isn't a valid calendar date. Handles every supported shape.
 */
function parseDateToken(token: string): string | null {
  const t = token.trim();

  // ISO YYYY-MM-DD
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return buildDate(+m[1], +m[2], +m[3]);

  // Month name D, YYYY  (comma + ordinal suffix optional)
  m = new RegExp(`^(${MONTH_ALT})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`, "i").exec(t);
  if (m) {
    const mo = monthFromName(m[1]);
    return mo ? buildDate(+m[3], mo, +m[2]) : null;
  }

  // D Month name YYYY
  m = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_ALT})\\s+(\\d{4})$`, "i").exec(t);
  if (m) {
    const mo = monthFromName(m[2]);
    return mo ? buildDate(+m[3], mo, +m[1]) : null;
  }

  // Month name YYYY (no day) → treat as the 1st
  m = new RegExp(`^(${MONTH_ALT})\\s+(\\d{4})$`, "i").exec(t);
  if (m) {
    const mo = monthFromName(m[1]);
    return mo ? buildDate(+m[2], mo, 1) : null;
  }

  // Numeric D/M/YYYY or M/D/YYYY (slash or dot). Disambiguate by value; when
  // both parts are <= 12 it is genuinely ambiguous, so default to D/M/YYYY
  // (matches ISO ordering and the Arabic/international convention). The choice
  // is deterministic, which is what freshness comparison actually requires.
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    if (a > 12 && b <= 12) return buildDate(y, b, a); // clearly D/M
    if (b > 12 && a <= 12) return buildDate(y, a, b); // clearly M/D
    return buildDate(y, b, a); // ambiguous → D/M/YYYY
  }

  return null;
}

// --- public API --------------------------------------------------------------

/**
 * Extract a document's "version" date. Prefers a date sitting next to a
 * recognized label ("Effective", "Last updated", Arabic equivalents); among
 * several labeled dates the latest wins (a "last updated" supersedes an older
 * "effective"). Returns a normalized YYYY-MM-DD, or null when nothing labeled
 * parses — callers then rely on the content hash.
 */
export function parseEffectiveDate(text: string): string | null {
  if (!text) return null;
  const src = normalizeDigits(text);

  const dates: string[] = [];
  for (const match of src.matchAll(LABELED_DATE)) {
    const iso = parseDateToken(match[1]);
    if (iso) dates.push(iso);
  }
  if (dates.length === 0) return null;

  // ISO strings sort lexicographically == chronologically; take the latest.
  dates.sort();
  return dates[dates.length - 1];
}

/**
 * SHA-256 of the normalized text (whitespace collapsed, trimmed, lowercased).
 * Stable across insignificant formatting differences but sensitive to any real
 * wording change.
 */
export function contentHash(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim().toLowerCase();
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

/** Compute both version signals for a freshly-fetched document. */
export function extractVersion(text: string): VersionInfo {
  return {
    effectiveDate: parseEffectiveDate(text),
    contentHash: contentHash(text),
  };
}

/**
 * Decide whether a cached version still matches the current document.
 * Date-first: if both sides have a parsed date, they must be equal. Otherwise
 * fall back to comparing content hashes. (The "no cached row" case is handled
 * by the engine, not here.)
 */
export function isUnchanged(cached: VersionInfo, current: VersionInfo): boolean {
  if (cached.effectiveDate && current.effectiveDate) {
    return cached.effectiveDate === current.effectiveDate;
  }
  return cached.contentHash === current.contentHash;
}

// Exported for tests / debugging: expose the bare-date scanner so callers can
// check whether text contains any date at all.
export function findFirstDate(text: string): string | null {
  const src = normalizeDigits(text);
  for (const match of src.matchAll(BARE_DATE)) {
    const iso = parseDateToken(match[0]);
    if (iso) return iso;
  }
  return null;
}
