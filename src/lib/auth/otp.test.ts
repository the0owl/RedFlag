import { describe, it, expect } from "vitest";
import { normalizeOtpCode } from "@/lib/auth/otp";

describe("normalizeOtpCode — accepts what users actually type", () => {
  it("a clean six-digit code passes through", () => {
    expect(normalizeOtpCode("123456")).toBe("123456");
  });
  it("strips the space in a pasted '123 456'", () => {
    expect(normalizeOtpCode("123 456")).toBe("123456");
  });
  it("strips a hyphen in '123-456'", () => {
    expect(normalizeOtpCode("123-456")).toBe("123456");
  });
  it("trims surrounding whitespace", () => {
    expect(normalizeOtpCode("  123456  ")).toBe("123456");
  });
  it("handles a tab-separated paste", () => {
    expect(normalizeOtpCode("123\t456")).toBe("123456");
  });
});

describe("normalizeOtpCode — Arabic locale keypads", () => {
  it("maps Arabic-Indic digits to ASCII", () => {
    expect(normalizeOtpCode("١٢٣٤٥٦")).toBe("123456");
  });
  it("maps extended Arabic-Indic (Persian) digits to ASCII", () => {
    expect(normalizeOtpCode("۱۲۳۴۵۶")).toBe("123456");
  });
  it("maps a mixed-script code", () => {
    expect(normalizeOtpCode("١٢٣456")).toBe("123456");
  });
  it("maps zeros correctly across both ranges", () => {
    expect(normalizeOtpCode("٠٠٠۰۰۰")).toBe("000000");
  });
});

describe("normalizeOtpCode — rejects anything that is not six digits", () => {
  const rejected: Array<[string, string]> = [
    ["12345", "too short"],
    ["1234567", "too long"],
    ["", "empty"],
    ["   ", "whitespace only"],
    ["abcdef", "letters"],
    ["12a456", "letter mixed in"],
    ["abc123456", "letters prefixed to a valid code"],
    ["12.3456", "a period is not a separator we strip"],
  ];
  for (const [input, why] of rejected) {
    it(`"${input}" → null (${why})`, () => {
      expect(normalizeOtpCode(input)).toBeNull();
    });
  }
});
