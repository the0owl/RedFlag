import { describe, expect, it } from "vitest";
import { formatInvoiceAmount } from "@/lib/billing/invoices";

describe("formatInvoiceAmount", () => {
  it("divides normal currencies by 100", () => {
    // Non-breaking space between symbol and digits varies by runtime; assert digits.
    expect(formatInvoiceAmount(1099, "usd", "en")).toMatch(/10\.99/);
    expect(formatInvoiceAmount(1099, "usd", "en")).toMatch(/\$/);
  });

  it("does not divide zero-decimal currencies", () => {
    // ¥1000 is 1000 yen, not 10. Dividing would show a hundredth of the charge.
    expect(formatInvoiceAmount(1000, "jpy", "en")).toMatch(/1,000/);
    expect(formatInvoiceAmount(50000, "krw", "en")).toMatch(/50,000/);
  });

  it("falls back to a plain string for an unknown currency code", () => {
    expect(formatInvoiceAmount(500, "zzz", "en")).toContain("ZZZ");
  });
});
