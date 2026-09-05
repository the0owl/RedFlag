import { describe, it, expect } from "vitest";
import { FAILURES, failureFor, isRemembered } from "./errors.js";

describe("failureFor", () => {
  it("names the site with no terms page, and offers the only thing that helps", () => {
    const f = failureFor("noDocsFound");
    expect(f).toMatchObject({ code: "noDocsFound", badge: "—" });
    expect(f.title).toMatch(/no terms page/i);
    // Retrying a site that has no terms can only fail again, so nothing here
    // suggests it.
    expect(f.detail).not.toMatch(/try again/i);
    expect(f.link.path).toBe("/");
  });

  it("reads the code out of the message it actually arrives in", () => {
    // The worker stores what was thrown, not a code: "Error: noCredits" and the
    // bare code have to land on the same failure.
    expect(failureFor("Error: noCredits").code).toBe("noCredits");
    expect(failureFor(new Error("unauthenticated").message).code).toBe("unauthenticated");
  });

  it("still has something to say about a failure it does not know", () => {
    for (const unknown of ["analyze 500", "Failed to fetch", "", null, undefined]) {
      const f = failureFor(unknown);
      expect(f.code).toBe("scanFailed");
      expect(f.badge).toBe("!");
      expect(f.title).toBeTruthy();
    }
  });

  it("gives every failure the three things the popup and the badge need", () => {
    for (const [code, f] of Object.entries(FAILURES)) {
      expect(f.title, code).toBeTruthy();
      expect(f.detail, code).toBeTruthy();
      expect(["—", "!"], code).toContain(f.badge);
    }
  });
});

describe("isRemembered", () => {
  it("keeps what describes the site and drops what describes the moment", () => {
    expect(isRemembered("noDocsFound")).toBe(true);
    expect(isRemembered("notLegalDoc")).toBe(true);
    // A busy model or an expired session is not a fact about the site, and
    // caching it would silence auto scan there for a day.
    expect(isRemembered("aiUnavailable")).toBe(false);
    expect(isRemembered("unauthenticated")).toBe(false);
    expect(isRemembered("noCredits")).toBe(false);
    expect(isRemembered("scanFailed")).toBe(false);
  });
});
