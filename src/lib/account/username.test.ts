import { describe, expect, it } from "vitest";
import {
  USERNAME_MIN,
  USERNAME_MAX,
  normalizeUsername,
  isReservedUsername,
} from "@/lib/account/username";

describe("normalizeUsername", () => {
  it("accepts letters, numbers and underscores", () => {
    expect(normalizeUsername("sara_a")).toBe("sara_a");
    expect(normalizeUsername("User_123")).toBe("User_123");
  });

  it("preserves casing", () => {
    expect(normalizeUsername("Sara_A")).toBe("Sara_A");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeUsername("  sara  ")).toBe("sara");
  });

  it("accepts the min and max lengths", () => {
    expect(normalizeUsername("a".repeat(USERNAME_MIN))).toBe("a".repeat(USERNAME_MIN));
    expect(normalizeUsername("a".repeat(USERNAME_MAX))).toBe("a".repeat(USERNAME_MAX));
  });

  it.each(["", "  ", "ab", "a".repeat(USERNAME_MAX + 1)])(
    "rejects out-of-bounds input %o",
    (value) => {
      expect(normalizeUsername(value)).toBeNull();
    },
  );

  it.each(["sara a", "sara@b", "sara-a", "sara.a", "café", "emoji😀"])(
    "rejects illegal characters in %o",
    (value) => {
      expect(normalizeUsername(value)).toBeNull();
    },
  );

  it.each([null, undefined, 42, {}])("rejects non-strings %o", (value) => {
    expect(normalizeUsername(value)).toBeNull();
  });
});

describe("isReservedUsername", () => {
  it.each(["admin", "ADMIN", "  Admin  ", "support", "itsflag", "billing"])(
    "reserves %o case- and whitespace-insensitively",
    (value) => {
      expect(isReservedUsername(value)).toBe(true);
    },
  );

  it("allows an ordinary name", () => {
    expect(isReservedUsername("sara_a")).toBe(false);
  });
});
