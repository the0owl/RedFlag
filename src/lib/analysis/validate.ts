/**
 * Content validation for a fetched page: does this text actually read like a
 * legal document?
 *
 * Needed because a URL being reachable proves nothing. Sites answer wrong
 * guesses with HTTP 200 and an error body (tiktok.com/terms -> "/404", Spotify's
 * "This page got tripped up"), or with a cookie-consent wall instead of the
 * policy. Analyzing those produces a confident, useless verdict — exactly the
 * "this is a 404 page" summaries users were seeing.
 *
 * Pure and dependency-free so it can be unit-tested without network access.
 */

/** Below this, there is not enough prose to be a real policy (Jina markdown). */
const MIN_LEGAL_CHARS = 1200;

/** Distinct legal markers required before we trust the text. */
const MIN_SIGNALS = 3;

/** Signals strong enough to override incidental error/consent wording. */
const STRONG_SIGNALS = 6;

// Clause-level cues that appear in real terms/privacy documents (EN + AR).
// Matched as distinct *groups*, so repetition of one phrase can't inflate the
// count — only genuine topical breadth does.
const LEGAL_SIGNALS: RegExp[] = [
  /terms of (service|use)|terms and conditions/i,
  /user agreement|end[- ]user agreement|eula/i,
  /privacy (policy|notice)/i,
  /you agree|by (using|accessing)|acceptance of/i,
  /governing law|jurisdiction|venue/i,
  /arbitrat/i,
  /class action|class[- ]wide/i,
  /limitation of liability|limit(ed)? our liability|no liability/i,
  /indemnif/i,
  /warrant(y|ies)|as is/i,
  /intellectual property|copyright|trademark/i,
  /terminat(e|ion)|suspend your account/i,
  /we reserve the right|at our (sole )?discretion/i,
  /personal (data|information)|we collect/i,
  /third part(y|ies)/i,
  /subscription|auto[- ]?renew|automatically renew|billing/i,
  /retention|retain your/i,
  /license to (use|your)|you grant/i,
  // Arabic
  /الشروط|الأحكام/,
  /الخصوصية|خصوصية/,
  /المسؤولية/,
  /التحكيم/,
  /البيانات الشخصية|المعلومات الشخصية/,
  /يحق لنا|نحتفظ بالحق/,
  /توافق على|بموجب استخدامك/,
];

// Cues that the page is an error screen, a bot wall, or a consent gate rather
// than the document itself. Kept generic — matched against real observed pages.
const ERROR_CUES: RegExp[] = [
  /page not found|not found|page does(n't| not) exist/i,
  /couldn'?t find|can'?t find this page|cannot find|we can'?t find/i,
  /\b404\b|\b500\b/,
  /couldn'?t load|could not load|failed to load|try refreshing/i,
  /got tripped up|something went wrong|an error occurred/i,
  /manage cookies|cookie consent|accept all cookies|before you continue/i,
  /enable javascript|javascript is (disabled|required)/i,
  /access denied|are you a (robot|human)|verify you are human|unusual traffic/i,
  // Arabic
  /الصفحة غير موجودة|لم نتمكن من العثور/,
  /حدث خطأ|إعادة المحاولة/,
  /إدارة ملفات تعريف الارتباط|قبول جميع/,
];

export type LegalTextRejection = "too_short" | "error_page" | "not_legal";

export interface LegalTextVerdict {
  /** True when the text is safe to spend an AI analysis on. */
  ok: boolean;
  /** Why it was rejected (diagnostics / logging). Absent when ok. */
  reason?: LegalTextRejection;
  /** How many distinct legal markers matched. */
  signals: number;
  /** How many distinct error/consent-wall cues matched. */
  errors: number;
}

function countMatches(patterns: RegExp[], text: string): number {
  let n = 0;
  for (const re of patterns) if (re.test(text)) n += 1;
  return n;
}

/**
 * Decide whether fetched text is a real legal document.
 *
 * Thresholds are calibrated against observed pages: TikTok's true terms score
 * 12+ signals with no error cues, while its soft-404 body is ~3k chars with 2
 * signals and 2 error cues, and Spotify's soft-500 has 0 signals. A page needs
 * enough length, enough topical breadth, and — if it shows error/consent
 * wording — enough strong legal content to prove that wording is incidental.
 */
export function looksLikeLegalText(text: string): LegalTextVerdict {
  const body = (text || "").trim();
  const signals = countMatches(LEGAL_SIGNALS, body);
  const errors = countMatches(ERROR_CUES, body);

  if (body.length < MIN_LEGAL_CHARS) {
    return { ok: false, reason: "too_short", signals, errors };
  }
  // Error/consent wording only disqualifies a page that isn't also densely
  // legal — real policies do sometimes discuss cookies or mention "404".
  if (errors > 0 && signals < STRONG_SIGNALS) {
    return { ok: false, reason: "error_page", signals, errors };
  }
  if (signals < MIN_SIGNALS) {
    return { ok: false, reason: "not_legal", signals, errors };
  }
  return { ok: true, signals, errors };
}
