/**
 * Minimal CSV reader for the admin site-registry import.
 *
 * Hand-rolled rather than pulled from npm: the input is three text columns
 * exported from a spreadsheet, and the awkward parts (quoted fields containing
 * commas, CRLF line endings, Excel's UTF-8 BOM) are a few lines each. What a
 * library would add is dialect detection and streaming, neither of which this
 * needs.
 */

export interface CsvRecord {
  fields: string[];
  /** 1-based line in the source file, so a skipped row can be pointed at. */
  line: number;
}

/**
 * Split CSV text into records. Follows RFC 4180 where it matters: double quotes
 * delimit a field, `""` inside a quoted field is a literal quote, and newlines
 * inside quotes belong to the field. Rows that are entirely blank are dropped.
 */
export function parseCsv(text: string): CsvRecord[] {
  // Excel prefixes UTF-8 exports with a BOM, which would otherwise become part
  // of the first header name.
  const src = text.replace(/^\uFEFF/, "");

  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  let i = 0;

  function endField(): void {
    fields.push(field);
    field = "";
  }

  function endRecord(): void {
    endField();
    if (fields.some((f) => f.trim() !== "")) {
      records.push({ fields, line: recordLine });
    }
    fields = [];
  }

  while (i < src.length) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      if (ch === "\n") line += 1;
      field += ch;
      i += 1;
      continue;
    }

    // A quote only opens a quoted field at the start of one; `a"b` keeps the
    // quote as data.
    if (ch === '"' && field.trim() === "") {
      field = "";
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      endField();
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      endRecord();
      line += 1;
      recordLine = line;
      i += 1;
      continue;
    }

    field += ch;
    i += 1;
  }

  // Flush a final record with no trailing newline. Harmless when the file does
  // end in one: the resulting all-blank record is dropped.
  endRecord();
  return records;
}

// --- site registry columns ---------------------------------------------------

/**
 * Accepted spellings per column. Spreadsheets label these inconsistently, and
 * an admin shouldn't have to rename headers to match ours — so we accept the
 * common variants and match on a normalized form (see normalizeHeader).
 *
 * A bare "website" counts as the URL, not the name: that is how it reads in
 * practice, and "website name" covers the other reading.
 */
const NAME_HEADERS = new Set([
  "name",
  "website name",
  "site name",
  "sitename",
  "company",
  "company name",
  "title",
]);

const SITE_URL_HEADERS = new Set([
  "url",
  "site url",
  "siteurl",
  "website url",
  "websiteurl",
  "website",
  "site",
  "domain",
  "link",
  "homepage",
]);

const TOS_URL_HEADERS = new Set([
  "tos url",
  "tosurl",
  "tos",
  "website tos url",
  "site tos url",
  "terms url",
  "termsurl",
  "terms",
  "terms of service",
  "terms of service url",
  "terms and conditions",
  "terms and conditions url",
  "tos link",
  "terms link",
]);

/** Lowercase, collapse separators, drop a trailing colon. */
function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/:$/, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SiteCsvRow {
  name: string;
  siteUrl: string;
  tosUrl: string;
  line: number;
}

export type SiteCsvProblem = "empty" | "missingColumns";

export type SiteCsvResult =
  | { ok: true; rows: SiteCsvRow[] }
  | { ok: false; problem: SiteCsvProblem };

function indexOfHeader(headers: string[], accepted: Set<string>): number {
  return headers.findIndex((h) => accepted.has(h));
}

/**
 * Map a CSV file to name / site URL / ToS URL rows.
 *
 * A header row is required. Guessing at a headerless file would silently import
 * the first site as a column name, or mis-order the columns — an explicit
 * "missingColumns" error the admin can act on is better than a table of junk.
 * The ToS URL column is optional, since a site may be registered before its
 * terms page is known.
 */
export function parseSiteCsv(text: string): SiteCsvResult {
  const records = parseCsv(text);
  if (records.length === 0) return { ok: false, problem: "empty" };

  const headers = records[0].fields.map(normalizeHeader);
  const nameAt = indexOfHeader(headers, NAME_HEADERS);
  const siteAt = indexOfHeader(headers, SITE_URL_HEADERS);
  const tosAt = indexOfHeader(headers, TOS_URL_HEADERS);
  if (nameAt === -1 || siteAt === -1) {
    return { ok: false, problem: "missingColumns" };
  }

  const rows = records.slice(1).map(({ fields, line }) => ({
    name: (fields[nameAt] ?? "").trim(),
    siteUrl: (fields[siteAt] ?? "").trim(),
    tosUrl: tosAt === -1 ? "" : (fields[tosAt] ?? "").trim(),
    line,
  }));

  if (rows.length === 0) return { ok: false, problem: "empty" };
  return { ok: true, rows };
}
