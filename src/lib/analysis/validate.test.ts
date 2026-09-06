/**
 * Regression tests for {@link looksLikeLegalText}'s error-page rule.
 *
 * Every case here came out of a full sweep of the 2,866-row site registry
 * (scripts/verify-registry.ts): 22 rows were condemned as "error pages" that are
 * in fact the real policy. The rule is `errors > 0 && signals < STRONG_SIGNALS`,
 * so a single incidental cue match is enough to reject a document that scores 5
 * legal signals — and three cues turned out to match ordinary policy prose:
 *
 *  - `\b404\b|\b500\b` hit "500 000 Dateien" (IONOS's hosting terms), "500 евро"
 *    (YouTube's Georgian terms) and "oficina 404" — an office number in an
 *    Argentine postal address (infobae).
 *  - `manage cookies` hit the cookie-settings link in the site footer, which
 *    sits on essentially every EU-facing page including real policies
 *    (moma.org, intuit.com, paramountplus.com).
 *  - bare `not found` / `cannot find` hit help-desk prose ("if you cannot find
 *    the information you need, contact us").
 *
 * These are live-path bugs, not artifacts of the sweep's HTML extraction: the
 * same patterns match Jina's markdown, so a user scanning those sites is told no
 * terms could be found. The fix narrows the cues to require error context; the
 * "must still reject" block below pins the soft-404 detection that motivated
 * them in the first place.
 */

import { describe, it, expect } from "vitest";
import { looksLikeLegalText } from "@/lib/analysis/validate";

/** Neutral prose to clear MIN_LEGAL_CHARS without adding signals or cues. */
const FILLER = "This paragraph continues the document body. ".repeat(30);

/**
 * Five legal signals — one under STRONG_SIGNALS, which is the band where a
 * single error cue decides the verdict.
 */
const FIVE_SIGNALS = [
  "Terms of Service",
  "By using this website you agree to these terms.",
  "Limitation of liability: we are not responsible for indirect damages.",
  "Governing law: the laws of the State of Delaware apply.",
  "Intellectual property remains with the company.",
].join("\n");

function policy(...extra: string[]): string {
  return [FIVE_SIGNALS, ...extra, FILLER].join("\n");
}

describe("looksLikeLegalText — cues that must not condemn a real policy", () => {
  it("accepts a policy that mentions a monetary amount of 500", () => {
    const verdict = looksLikeLegalText(
      policy("Our liability is capped at 500 EUR or the fees paid, whichever is greater."),
    );
    expect(verdict.reason).toBeUndefined();
    expect(verdict.ok).toBe(true);
  });

  it("accepts a policy whose contact address contains a 404 office number", () => {
    const verdict = looksLikeLegalText(
      policy("Registered at Humboldt 1550, piso 4, oficina 404, Buenos Aires."),
    );
    expect(verdict.ok).toBe(true);
  });

  it("accepts a policy that quotes a file-count limit of 500 000", () => {
    const verdict = looksLikeLegalText(
      policy("Hosting packages are limited to 500 000 individual files."),
    );
    expect(verdict.ok).toBe(true);
  });

  it("accepts a policy with a Manage cookies link in the footer", () => {
    const verdict = looksLikeLegalText(
      policy("About cookies  Manage cookies  Legal  Privacy  Security"),
    );
    expect(verdict.ok).toBe(true);
  });

  it("accepts a policy that tells the reader what to do if they cannot find something", () => {
    const verdict = looksLikeLegalText(
      policy("If you cannot find the information you need, please contact support."),
    );
    expect(verdict.ok).toBe(true);
  });
});

describe("looksLikeLegalText — error pages it must still reject", () => {
  it("rejects a body whose status code carries error context", () => {
    for (const line of [
      "Error 404",
      "404 Error",
      "HTTP 404",
      "404 - Page Not Found",
      "Error 500",
      "500 Internal Server Error",
    ]) {
      const verdict = looksLikeLegalText(policy(line));
      expect(verdict.reason, line).toBe("error_page");
    }
  });

  it("rejects a page that says it cannot find the page", () => {
    for (const line of [
      "We couldn't find the page you requested.",
      "We can't find that page.",
      "Sorry, we cannot find the page you are looking for.",
    ]) {
      const verdict = looksLikeLegalText(policy(line));
      expect(verdict.reason, line).toBe("error_page");
    }
  });

  it("rejects a consent gate standing in for the document", () => {
    const verdict = looksLikeLegalText(
      policy("Before you continue: accept all cookies to use this site."),
    );
    expect(verdict.reason).toBe("error_page");
  });

  it("still lets a densely legal document through despite an error cue", () => {
    const verdict = looksLikeLegalText(
      [
        FIVE_SIGNALS,
        "Arbitration and class action waiver apply to all disputes.",
        "We reserve the right to terminate your account at our sole discretion.",
        "Page not found errors do not suspend these terms.",
        FILLER,
      ].join("\n"),
    );
    expect(verdict.signals).toBeGreaterThanOrEqual(6);
    expect(verdict.ok).toBe(true);
  });
});
