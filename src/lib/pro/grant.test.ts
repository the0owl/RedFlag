import { describe, it, expect } from "vitest";
import { addOneMonth } from "./grant";

/** Compare as an ISO date so a timezone never enters the assertion. */
function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

describe("addOneMonth", () => {
  it("keeps the same day in the next month", () => {
    expect(iso(addOneMonth(new Date("2026-03-15T10:30:00Z")))).toBe(
      "2026-04-15",
    );
  });

  it("clamps 31 January to the end of February", () => {
    // Naive setMonth(+1) here yields 3 March, silently handing out three extra
    // days. This is the case the function exists for.
    expect(iso(addOneMonth(new Date("2026-01-31T00:00:00Z")))).toBe(
      "2026-02-28",
    );
  });

  it("clamps to 29 February in a leap year", () => {
    expect(iso(addOneMonth(new Date("2028-01-31T00:00:00Z")))).toBe(
      "2028-02-29",
    );
  });

  it("clamps 31 May to 30 June", () => {
    expect(iso(addOneMonth(new Date("2026-05-31T00:00:00Z")))).toBe(
      "2026-06-30",
    );
  });

  it("rolls the year over from December", () => {
    expect(iso(addOneMonth(new Date("2026-12-15T00:00:00Z")))).toBe(
      "2027-01-15",
    );
  });

  it("keeps 30 April as 30 May", () => {
    expect(iso(addOneMonth(new Date("2026-04-30T00:00:00Z")))).toBe(
      "2026-05-30",
    );
  });

  it("preserves the time of day", () => {
    const end = addOneMonth(new Date("2026-03-15T10:30:00Z"));
    expect(end.toISOString()).toBe("2026-04-15T10:30:00.000Z");
  });

  it("does not mutate its argument", () => {
    const from = new Date("2026-03-15T00:00:00Z");
    addOneMonth(from);
    expect(from.toISOString()).toBe("2026-03-15T00:00:00.000Z");
  });
});
