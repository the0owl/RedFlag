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
 * The clause and error vocabularies live in ./lexicon and cover every language
 * the scanner supports, so a Turkish or Japanese policy validates on its own
 * wording instead of needing English boilerplate to sneak through.
 *
 * Pure and dependency-free so it can be unit-tested without network access.
 */

import { fold, BODY_LEGAL_SIGNALS, BODY_ERROR_CUES } from "./lexicon";

/** Below this, there is not enough prose to be a real policy (Jina markdown). */
const MIN_LEGAL_CHARS = 1200;

/**
 * Below this, a CJK document is too thin to be a real policy. Chinese, Japanese
 * and Korean carry far more meaning per character than alphabetic scripts, so a
 * complete policy can sit well under the 1200-char floor without being a stub.
 */
const MIN_LEGAL_CHARS_CJK = 400;

/** Distinct legal markers required before we trust the text. */
const MIN_SIGNALS = 3;

/** Signals strong enough to override incidental error/consent wording. */
const STRONG_SIGNALS = 6;

/** Fraction of CJK characters above which we apply the CJK length floor. */
const CJK_RATIO = 0.2;

const CJK_CHARS =
  /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/gu;

/** True when the text is predominantly CJK and needs the shorter length floor. */
function isCjkHeavy(text: string): boolean {
  if (!text) return false;
  const cjk = text.match(CJK_CHARS)?.length ?? 0;
  return cjk / text.length >= CJK_RATIO;
}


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
 *
 * Matching runs against folded text (lowercased, Latin diacritics stripped), so
 * "Gizlilik Politikası" and "gizlilik politikasi" score identically.
 */
export function looksLikeLegalText(text: string): LegalTextVerdict {
  const body = (text || "").trim();
  const folded = fold(body);
  const signals = countMatches(BODY_LEGAL_SIGNALS, folded);
  const errors = countMatches(BODY_ERROR_CUES, folded);

  const minChars = isCjkHeavy(body) ? MIN_LEGAL_CHARS_CJK : MIN_LEGAL_CHARS;
  if (body.length < minChars) {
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
