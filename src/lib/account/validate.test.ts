import { describe, expect, it } from "vitest";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/errors";
import { validatePasswordChange, matchesDeleteConfirmation } from "@/lib/account/validate";

describe("validatePasswordChange", () => {
  const base = { current: "oldpass", next: "newpass1", confirm: "newpass1" };

  it("accepts a valid change", () => {
    expect(validatePasswordChange(base)).toBeNull();
  });

  it("rejects a too-short new password", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH - 1);
    expect(validatePasswordChange({ ...base, next: pw, confirm: pw })).toBe("passwordTooShort");
  });

  it("rejects mismatched confirmation", () => {
    expect(validatePasswordChange({ ...base, confirm: "different" })).toBe("passwordMismatch");
  });

  it("rejects an unchanged password", () => {
    expect(validatePasswordChange({ current: "samepass", next: "samepass", confirm: "samepass" })).toBe(
      "passwordUnchanged",
    );
  });

  it("checks length before equality-to-current", () => {
    // A short password equal to the current one reports short, not unchanged.
    expect(validatePasswordChange({ current: "abc", next: "abc", confirm: "abc" })).toBe(
      "passwordTooShort",
    );
  });
});

describe("matchesDeleteConfirmation", () => {
  it("matches case- and whitespace-insensitively", () => {
    expect(matchesDeleteConfirmation("  Sara@Example.com ", "sara@example.com")).toBe(true);
  });

  it("rejects a different address", () => {
    expect(matchesDeleteConfirmation("someone@else.com", "sara@example.com")).toBe(false);
  });
});
