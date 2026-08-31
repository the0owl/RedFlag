import { describe, it, expect } from "vitest";
import { validateProRequest } from "./validate";
import { PITCH_MAX } from "./options";

/** A complete, valid submission. Each test overrides one field. */
const good = {
  full_name: "Sara Ahmed",
  applicant_kind: "developer",
  profile_url: "",
  found_us_on: "reddit",
  audience_size: "",
  country: "",
  intended_use: "",
  pitch: "",
};

function problem(patch: Record<string, unknown>): string | null {
  const result = validateProRequest({ ...good, ...patch });
  return result.ok ? null : result.problem;
}

describe("validateProRequest", () => {
  it("accepts the minimum viable submission", () => {
    const result = validateProRequest(good);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.full_name).toBe("Sara Ahmed");
    expect(result.answers.applicant_kind).toBe("developer");
  });

  it("trims the name and stores empty optionals as null", () => {
    const result = validateProRequest({ ...good, full_name: "  Sara  " });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.full_name).toBe("Sara");
    expect(result.answers.profile_url).toBeNull();
    expect(result.answers.audience_size).toBeNull();
    expect(result.answers.country).toBeNull();
    expect(result.answers.intended_use).toBeNull();
    expect(result.answers.pitch).toBeNull();
  });

  it.each([
    ["", "nameInvalid"],
    ["   ", "nameInvalid"],
    ["A", "nameInvalid"],
    ["x".repeat(81), "nameInvalid"],
  ])("rejects the name %j", (full_name, expected) => {
    expect(problem({ full_name })).toBe(expected);
  });

  it("accepts a name at each boundary", () => {
    expect(problem({ full_name: "Jo" })).toBeNull();
    expect(problem({ full_name: "x".repeat(80) })).toBeNull();
  });

  it("rejects a role that is not on the list", () => {
    expect(problem({ applicant_kind: "wizard" })).toBe("kindInvalid");
    expect(problem({ applicant_kind: "" })).toBe("kindInvalid");
  });

  it.each(["influencer", "blogger", "other"])(
    "requires a URL from a %s",
    (applicant_kind) => {
      expect(problem({ applicant_kind, profile_url: "" })).toBe("urlRequired");
      expect(
        problem({ applicant_kind, profile_url: "https://x.com/sara" }),
      ).toBeNull();
    },
  );

  it.each(["person", "developer", "founder"])(
    "does not require a URL from a %s",
    (applicant_kind) => {
      expect(problem({ applicant_kind, profile_url: "" })).toBeNull();
    },
  );

  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "not a url",
    "http://localhost",
    "ftp://files.example.com",
    "https://",
  ])("rejects the URL %j", (profile_url) => {
    expect(problem({ applicant_kind: "blogger", profile_url })).toBe(
      "urlInvalid",
    );
  });

  it("normalizes a URL typed without a scheme", () => {
    const result = validateProRequest({
      ...good,
      applicant_kind: "blogger",
      profile_url: "  sara.blog/about  ",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.profile_url).toBe("https://sara.blog/about");
  });

  it("keeps a URL supplied by a role that does not need one", () => {
    const result = validateProRequest({
      ...good,
      profile_url: "https://sara.dev",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.profile_url).toBe("https://sara.dev");
  });

  it("rejects a referral source that is not on the list", () => {
    expect(problem({ found_us_on: "carrier pigeon" })).toBe("sourceInvalid");
    expect(problem({ found_us_on: "" })).toBe("sourceInvalid");
  });

  it("rejects an audience size that is not on the list", () => {
    expect(problem({ audience_size: "loads" })).toBe("audienceInvalid");
    expect(problem({ audience_size: "10k_100k" })).toBeNull();
  });

  it("rejects an intended use that is not on the list", () => {
    expect(problem({ intended_use: "mischief" })).toBe("useInvalid");
    expect(problem({ intended_use: "research" })).toBeNull();
  });

  it("rejects an overlong country", () => {
    expect(problem({ country: "x".repeat(57) })).toBe("countryInvalid");
    expect(problem({ country: "x".repeat(56) })).toBeNull();
  });

  it("accepts a pitch of exactly the limit and rejects one over", () => {
    expect(problem({ pitch: "x".repeat(PITCH_MAX) })).toBeNull();
    expect(problem({ pitch: "x".repeat(PITCH_MAX + 1) })).toBe("pitchTooLong");
  });

  it("measures the pitch after trimming", () => {
    expect(problem({ pitch: `  ${"x".repeat(PITCH_MAX)}  ` })).toBeNull();
  });

  it("ignores non-string input rather than throwing", () => {
    expect(problem({ full_name: undefined })).toBe("nameInvalid");
    expect(problem({ pitch: 42 })).toBeNull();
    expect(problem({ country: null })).toBeNull();
  });

  it("reports the name before the role", () => {
    expect(problem({ full_name: "", applicant_kind: "wizard" })).toBe(
      "nameInvalid",
    );
  });
});
