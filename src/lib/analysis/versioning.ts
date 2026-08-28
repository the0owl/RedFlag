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

// Non-ASCII digit ranges → ASCII, so numeric dates written in Arabic, Persian,
// Devanagari, Thai or fullwidth CJK forms parse too. Each range is contiguous
// and ordered 0-9, so the conversion is just an offset from its base codepoint.
const DIGIT_BASES = [
  0x0660, // Arabic-Indic ٠-٩
  0x06f0, // Extended Arabic-Indic / Persian ۰-۹
  0x0966, // Devanagari ०-९
  0x09e6, // Bengali ০-৯
  0x0e50, // Thai ๐-๙
  0xff10, // Fullwidth ０-９
];

function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹०-९০-৯๐-๙０-９]/g, (ch) => {
    const code = ch.charCodeAt(0);
    for (const base of DIGIT_BASES) {
      if (code >= base && code <= base + 9) return String(code - base);
    }
    return ch;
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
  // Turkish
  "ocak": 1, "şubat": 2, "subat": 2, "mart": 3, "nisan": 4, "mayıs": 5,
  "mayis": 5, "haziran": 6, "temmuz": 7, "ağustos": 8, "agustos": 8,
  "eylül": 9, "eylul": 9, "ekim": 10, "kasım": 11, "kasim": 11,
  "aralık": 12, "aralik": 12,
  // Spanish
  "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
  "julio": 7, "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10,
  "noviembre": 11, "diciembre": 12,
  // Portuguese
  "janeiro": 1, "fevereiro": 2, "março": 3, "marco": 3, "maio": 5,
  "junho": 6, "julho": 7, "setembro": 9, "outubro": 10, "novembro": 11,
  "dezembro": 12,
  // French
  "janvier": 1, "février": 2, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5,
  "juin": 6, "juillet": 7, "août": 8, "aout": 8, "septembre": 9,
  "octobre": 10, "novembre": 11, "décembre": 12, "decembre": 12,
  // German (only names not already listed above)
  "januar": 1, "februar": 2, "märz": 3, "maerz": 3, "juni": 6,
  "juli": 7, "oktober": 10, "dezember": 12,
  // Italian
  "gennaio": 1, "febbraio": 2, "aprile": 4, "maggio": 5, "giugno": 6,
  "luglio": 7, "settembre": 9, "ottobre": 10, "dicembre": 12,
  // Dutch
  "januari": 1, "februari": 2, "maart": 3, "mei": 5, "augustus": 8,
  // Indonesian / Malay
  "agustus": 8, "desember": 12, "ogos": 8, "disember": 12,
  // Russian (nominative + genitive, as dates use the genitive)
  "январь": 1, "января": 1, "февраль": 2, "февраля": 2, "март": 3, "марта": 3,
  "апрель": 4, "апреля": 4, "май": 5, "мая": 5, "июнь": 6, "июня": 6,
  "июль": 7, "июля": 7, "август": 8, "августа": 8, "сентябрь": 9,
  "сентября": 9, "октябрь": 10, "октября": 10, "ноябрь": 11, "ноября": 11,
  "декабрь": 12, "декабря": 12,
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
// Filler between a day/month and its neighbour: the Romance "de"/"di"/"del" in
// "15 de enero de 2025", and the trailing dot German writes after the day
// ("15. Januar 2025").
const DAY_END = String.raw`(?:st|nd|rd|th)?\.?`;
const OF = String.raw`(?:de|del|di|d'|van|av)?\s*`;
const ISO = String.raw`\d{4}-\d{2}-\d{2}`;
const MONTH_D_Y = `${MONTH}\\s+\\d{1,2}${DAY_END},?\\s+${OF}\\d{4}`; // July 30, 2026
const D_MONTH_Y = `\\d{1,2}${DAY_END}\\s+${OF}${MONTH}\\s+${OF}\\d{4}`; // 15 de enero de 2025
const MONTH_Y = `${MONTH}\\s+${OF}\\d{4}`; // January 2025
// 2026年8月28日 / 2026년 8월 28일 — CJK writes the unit after each number.
const CJK_YMD = String.raw`\d{4}\s*[年년]\s*\d{1,2}\s*[月월]\s*\d{1,2}\s*[日일]`;
const CJK_YM = String.raw`\d{4}\s*[年년]\s*\d{1,2}\s*[月월]`;
// Year-first with dots or slashes: 2026.08.28, 2026/8/28 (common in JP/KR/CN/HU).
const Y_FIRST = String.raw`\d{4}[/.]\d{1,2}[/.]\d{1,2}`;
const NUMERIC = String.raw`\d{1,2}[/.]\d{1,2}[/.]\d{4}`; // 15/01/2025 or 1.15.2025

// Order matters: most specific first. MONTH_D_Y and D_MONTH_Y before MONTH_Y so
// the day isn't dropped; CJK_YMD before CJK_YM for the same reason; ISO and
// Y_FIRST before NUMERIC so a leading 4-digit year isn't misread as a day.
const DATE_ALT = `(?:${ISO}|${CJK_YMD}|${CJK_YM}|${MONTH_D_Y}|${D_MONTH_Y}|${MONTH_Y}|${Y_FIRST}|${NUMERIC})`;

// --- label + date regex ------------------------------------------------------

// Recognized "version" labels. English uses \b anchoring; non-Latin labels are
// listed literally (their scripts have no case and \b is unreliable there).
// Missing a label isn't fatal — callers fall back to the content hash — but a
// parsed date makes cache reuse survive cosmetic rewording, so covering the
// languages we scan is worth the table.
const EN_LABEL = String.raw`\b(?:effective(?:\s+date)?|last\s+(?:updated|revised|modified|amended)|updated|revised|modified|amended|in\s+effect)`;
// Latin-script non-English labels, matched case-insensitively. Accents are
// spelled out here because this regex runs on the raw document, not folded text.
const LATIN_LABEL = [
  // Turkish
  "son güncelleme", "son guncelleme", "güncellenme tarihi", "yürürlük tarihi",
  "yururluk tarihi", "geçerlilik tarihi",
  // Spanish / Portuguese
  "última actualización", "ultima actualizacion", "última actualização",
  "ultima atualizacao", "fecha de entrada en vigor", "vigente desde",
  "em vigor a partir de",
  // French
  "dernière mise à jour", "derniere mise a jour", "mise à jour le",
  "en vigueur le", "date d'entrée en vigueur",
  // German / Dutch
  "letzte aktualisierung", "zuletzt aktualisiert", "stand vom", "gültig ab",
  "gueltig ab", "laatst bijgewerkt", "laatste update",
  // Italian
  "ultimo aggiornamento", "in vigore dal",
  // Nordic
  "senast uppdaterad", "sist oppdatert", "senest opdateret", "päivitetty",
  "paivitetty", "viimeksi päivitetty",
  // Slavic / other European
  "ostatnia aktualizacja", "obowiązuje od", "obowiazuje od",
  "poslední aktualizace", "posledni aktualizace",
  "ultima actualizare", "utolsó frissítés", "utolso frissites",
  // Indonesian / Malay / Vietnamese
  "terakhir diperbarui", "kemas kini terakhir", "cập nhật lần cuối",
  "cap nhat lan cuoi", "có hiệu lực từ",
].map(escapeRe).join("|");
const AR_LABEL = [
  "آخر تحديث", "آخر تعديل", "تاريخ السريان", "تاريخ النفاذ",
  "يسري اعتبارًا", "يسري اعتبارا", "ساري المفعول", "تم التحديث",
  // Persian / Hebrew
  "آخرین بروزرسانی", "آخرین به‌روزرسانی", "تاریخ اجرا",
  "עדכון אחרון", "תאריך תחילה",
].map(escapeRe).join("|");
// CJK / Cyrillic / Greek / Thai / Hindi labels.
const OTHER_LABEL = [
  // Chinese / Japanese / Korean
  "最后更新", "最後更新", "更新日期", "生效日期", "最終更新日", "最終更新",
  "施行日", "改定日", "최종 업데이트", "시행일", "개정일",
  // Russian / Ukrainian
  "последнее обновление", "дата вступления в силу", "обновлено",
  "останнє оновлення", "дата набрання чинності",
  // Greek / Thai / Hindi
  "τελευταία ενημέρωση", "ημερομηνία ισχύος",
  "อัปเดตล่าสุด", "มีผลบังคับใช้",
  "अंतिम अद्यतन", "प्रभावी तिथि",
].map(escapeRe).join("|");
const LABEL = `(?:${EN_LABEL}|${LATIN_LABEL}|${AR_LABEL}|${OTHER_LABEL})`;

// Optional glue between a label and its date: punctuation (including the CJK
// fullwidth colon, which is what "最后更新：" actually uses) and/or a small set of
// prepositions across the supported languages.
const CONNECTOR = String.raw`\s*(?:[:：]|[-–—])?\s*(?:on|as\s+of|from|of|el|de|desde|du|le|am|vom|ab|dal|op|den|od|dnia|tarihi|itibarıyla|itibariyla|с|від|από|เมื่อ|اعتبارًا\s+من|اعتبارا\s+من|من|از)?\s*`;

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

  // CJK 2026年8月28日 / 2026년 8월 28일 (day optional → treat as the 1st)
  m = /^(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월](?:\s*(\d{1,2})\s*[日일])?$/.exec(t);
  if (m) return buildDate(+m[1], +m[2], m[3] ? +m[3] : 1);

  // Year-first with dots or slashes: 2026.08.28
  m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(t);
  if (m) return buildDate(+m[1], +m[2], +m[3]);

  // Month name D, YYYY  (comma, ordinal suffix, trailing dot, "de" all optional)
  m = new RegExp(`^(${MONTH_ALT})\\s+(\\d{1,2})${DAY_END},?\\s+${OF}(\\d{4})$`, "i").exec(t);
  if (m) {
    const mo = monthFromName(m[1]);
    return mo ? buildDate(+m[3], mo, +m[2]) : null;
  }

  // D Month name YYYY — "1 January 2025", "15. Januar 2025", "15 de enero de 2025"
  m = new RegExp(`^(\\d{1,2})${DAY_END}\\s+${OF}(${MONTH_ALT})\\s+${OF}(\\d{4})$`, "i").exec(t);
  if (m) {
    const mo = monthFromName(m[2]);
    return mo ? buildDate(+m[3], mo, +m[1]) : null;
  }

  // Month name YYYY (no day) → treat as the 1st
  m = new RegExp(`^(${MONTH_ALT})\\s+${OF}(\\d{4})$`, "i").exec(t);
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
