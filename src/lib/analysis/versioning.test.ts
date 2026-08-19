import { describe, it, expect } from "vitest";
import {
  parseEffectiveDate,
  contentHash,
  extractVersion,
  isUnchanged,
} from "@/lib/analysis/versioning";

describe("parseEffectiveDate — formats the user listed", () => {
  const cases: Array<[string, string]> = [
    ["Effective July 30, 2026", "2026-07-30"],
    ["Effective from 1 January 2025", "2025-01-01"],
    ["Effective: January 15, 2026", "2026-01-15"],
    ["Last Updated: February 7, 2022", "2022-02-07"],
  ];
  for (const [input, expected] of cases) {
    it(`"${input}" → ${expected}`, () => {
      expect(parseEffectiveDate(input)).toBe(expected);
    });
  }
});

describe("parseEffectiveDate — more English shapes", () => {
  it("ISO date after a label", () => {
    expect(parseEffectiveDate("Last updated: 2025-03-09")).toBe("2025-03-09");
  });
  it("month + year only → first of month", () => {
    expect(parseEffectiveDate("Effective January 2025")).toBe("2025-01-01");
  });
  it("ordinal suffix (30th)", () => {
    expect(parseEffectiveDate("Effective July 30th, 2026")).toBe("2026-07-30");
  });
  it("abbreviated month", () => {
    expect(parseEffectiveDate("Last updated: Feb 7, 2022")).toBe("2022-02-07");
  });
  it("'last revised' label", () => {
    expect(parseEffectiveDate("Last revised on August 3, 2024")).toBe("2024-08-03");
  });
  it("'in effect as of' label", () => {
    expect(parseEffectiveDate("These terms are in effect as of March 1, 2023")).toBe(
      "2023-03-01",
    );
  });
  it("numeric D/M/YYYY (day > 12 disambiguates)", () => {
    expect(parseEffectiveDate("Last updated 15/03/2025")).toBe("2025-03-15");
  });
  it("numeric M/D/YYYY (day > 12 in 2nd slot)", () => {
    expect(parseEffectiveDate("Last updated 03/15/2025")).toBe("2025-03-15");
  });
  it("ambiguous numeric defaults to D/M/YYYY", () => {
    expect(parseEffectiveDate("Effective 04/05/2025")).toBe("2025-05-04");
  });
});

describe("parseEffectiveDate — latest labeled date wins", () => {
  it("last-updated supersedes an older effective date", () => {
    const text =
      "Effective January 1, 2020. These terms were last updated February 7, 2022.";
    expect(parseEffectiveDate(text)).toBe("2022-02-07");
  });
});

describe("parseEffectiveDate — Arabic", () => {
  it("Arabic label + Arabic Gregorian month", () => {
    expect(parseEffectiveDate("آخر تحديث: 7 فبراير 2022")).toBe("2022-02-07");
  });
  it("Arabic label + ISO date", () => {
    expect(parseEffectiveDate("تاريخ السريان: 2025-01-01")).toBe("2025-01-01");
  });
  it("Arabic label + Arabic-Indic digits", () => {
    expect(parseEffectiveDate("آخر تحديث: ١٥ يناير ٢٠٢٥")).toBe("2025-01-15");
  });
  it("Levantine month name (كانون الثاني = January)", () => {
    expect(parseEffectiveDate("يسري اعتبارًا من 5 كانون الثاني 2024")).toBe(
      "2024-01-05",
    );
  });
});

describe("parseEffectiveDate — precision (no false positives)", () => {
  it("returns null when there is no date", () => {
    expect(parseEffectiveDate("These terms govern your use of the service.")).toBeNull();
  });
  it("ignores an unlabeled date in the body", () => {
    expect(
      parseEffectiveDate("Our company was founded in March 2019 and we love users."),
    ).toBeNull();
  });
  it("rejects an impossible calendar date", () => {
    expect(parseEffectiveDate("Effective February 30, 2022")).toBeNull();
  });
  it("handles empty input", () => {
    expect(parseEffectiveDate("")).toBeNull();
  });
});

describe("contentHash", () => {
  it("is stable for identical normalized text", () => {
    expect(contentHash("Hello   World")).toBe(contentHash("hello world"));
  });
  it("ignores leading/trailing whitespace and case", () => {
    expect(contentHash("  Terms Of Service ")).toBe(contentHash("terms of service"));
  });
  it("differs when wording changes", () => {
    expect(contentHash("we may share data")).not.toBe(contentHash("we never share data"));
  });
  it("produces a 64-char hex sha-256", () => {
    expect(contentHash("anything")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("isUnchanged", () => {
  const hashA = contentHash("policy A");
  const hashB = contentHash("policy B");

  it("unchanged when both dates present and equal", () => {
    expect(
      isUnchanged(
        { effectiveDate: "2025-01-01", contentHash: hashA },
        { effectiveDate: "2025-01-01", contentHash: hashB }, // hash differs, date wins
      ),
    ).toBe(true);
  });
  it("changed when both dates present but differ", () => {
    expect(
      isUnchanged(
        { effectiveDate: "2024-01-01", contentHash: hashA },
        { effectiveDate: "2025-01-01", contentHash: hashA }, // same hash, date wins
      ),
    ).toBe(false);
  });
  it("falls back to hash when a date is missing (equal hash → unchanged)", () => {
    expect(
      isUnchanged(
        { effectiveDate: null, contentHash: hashA },
        { effectiveDate: null, contentHash: hashA },
      ),
    ).toBe(true);
  });
  it("falls back to hash when a date is missing (different hash → changed)", () => {
    expect(
      isUnchanged(
        { effectiveDate: "2025-01-01", contentHash: hashA },
        { effectiveDate: null, contentHash: hashB },
      ),
    ).toBe(false);
  });
});

describe("extractVersion", () => {
  it("returns both signals together", () => {
    const v = extractVersion("Last updated: February 7, 2022. Some body text.");
    expect(v.effectiveDate).toBe("2022-02-07");
    expect(v.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
