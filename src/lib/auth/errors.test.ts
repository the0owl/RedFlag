import { describe, expect, it } from "vitest";
import {
  PASSWORD_MIN_LENGTH,
  mapAuthError,
  validateSignInInput,
  validateSignUpInput,
} from "./errors";

describe("validateSignUpInput", () => {
  it("accepts a well-formed address and a long-enough password", () => {
    expect(validateSignUpInput("a@b.co", "hunter2")).toBeNull();
  });

  it("accepts a password of exactly the minimum length", () => {
    expect(validateSignUpInput("a@b.co", "x".repeat(PASSWORD_MIN_LENGTH))).toBeNull();
  });

  it.each(["", "   ", "nobody", "@b.co", "a@"])(
    "rejects %o as an address",
    (email) => {
      expect(validateSignUpInput(email, "hunter2")).toBe("invalidEmail");
    },
  );

  it("reports a short password as short, not as bad credentials", () => {
    // The old code returned "invalidCredentials" here, which rendered as
    // "Invalid email or password." while signing *up* — nonsense copy.
    expect(validateSignUpInput("a@b.co", "x".repeat(PASSWORD_MIN_LENGTH - 1))).toBe(
      "passwordTooShort",
    );
  });

  it("reports a missing password as short", () => {
    expect(validateSignUpInput("a@b.co", "")).toBe("passwordTooShort");
  });

  it("checks the address before the password", () => {
    expect(validateSignUpInput("", "")).toBe("invalidEmail");
  });
});

describe("validateSignInInput", () => {
  it("accepts any non-empty pair — the server decides if they match", () => {
    expect(validateSignInInput("a@b.co", "x")).toBeNull();
  });

  it.each([
    ["", "hunter2"],
    ["a@b.co", ""],
    ["   ", "hunter2"],
  ])("rejects (%o, %o) without hinting which half was wrong", (email, password) => {
    expect(validateSignInInput(email, password)).toBe("invalidCredentials");
  });
});

describe("mapAuthError", () => {
  it.each([
    ["email_address_invalid", "invalidEmail"],
    ["validation_failed", "invalidEmail"],
    ["weak_password", "passwordTooShort"],
    ["user_already_exists", "emailInUse"],
    ["email_exists", "emailInUse"],
    ["over_email_send_rate_limit", "emailRateLimited"],
    ["over_request_rate_limit", "emailRateLimited"],
    ["email_not_confirmed", "emailNotConfirmed"],
    ["email_address_not_authorized", "emailSendFailed"],
  ])("maps the %o code to %o", (code, expected) => {
    expect(mapAuthError({ code, message: "raw text" })).toBe(expected);
  });

  it("treats unexpected_failure while sending mail as a send failure", () => {
    expect(
      mapAuthError({
        code: "unexpected_failure",
        message: "Error sending confirmation email",
      }),
    ).toBe("emailSendFailed");
  });

  it("passes a genuinely unexpected failure through verbatim", () => {
    expect(
      mapAuthError({ code: "unexpected_failure", message: "database is down" }),
    ).toBe("database is down");
  });

  // Older GoTrue responses, and some proxies, carry no `code` at all.
  it.each([
    ["Unable to validate email address: invalid format", "invalidEmail"],
    ["Password should be at least 6 characters", "passwordTooShort"],
    ["User already registered", "emailInUse"],
    ["Email rate limit exceeded", "emailRateLimited"],
    ["Error sending confirmation email", "emailSendFailed"],
    ["Email address not authorized", "emailSendFailed"],
    ["Email not confirmed", "emailNotConfirmed"],
  ])("falls back to matching the message %o", (message, expected) => {
    expect(mapAuthError({ message })).toBe(expected);
  });

  it("matches messages case-insensitively", () => {
    expect(mapAuthError({ message: "EMAIL RATE LIMIT EXCEEDED" })).toBe(
      "emailRateLimited",
    );
  });

  it("returns an unrecognized message unchanged rather than swallowing it", () => {
    expect(mapAuthError({ message: "Something new from Supabase" })).toBe(
      "Something new from Supabase",
    );
  });

  it("never returns an empty string, so the UI always has something to show", () => {
    expect(mapAuthError({ message: "" })).toBe("unknownError");
    expect(mapAuthError({ message: "   " })).toBe("unknownError");
  });
});
