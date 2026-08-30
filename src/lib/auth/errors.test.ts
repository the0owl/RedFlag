import { describe, expect, it } from "vitest";
import {
  PASSWORD_MIN_LENGTH,
  mapAuthError,
  validateNewPassword,
  validateResetInput,
  validateSignInInput,
  validateSignUpInput,
} from "./errors";

const goodSignUp = {
  username: "sara_a",
  email: "a@b.co",
  password: "hunter2",
  confirm: "hunter2",
};

describe("validateSignUpInput", () => {
  it("accepts a well-formed submission", () => {
    expect(validateSignUpInput(goodSignUp)).toBeNull();
  });

  it("accepts a password of exactly the minimum length", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH);
    expect(validateSignUpInput({ ...goodSignUp, password: pw, confirm: pw })).toBeNull();
  });

  it.each(["", "ab", "sara a", "sara@b"])("rejects the username %o", (username) => {
    expect(validateSignUpInput({ ...goodSignUp, username })).toBe("usernameInvalid");
  });

  it("rejects a reserved username", () => {
    expect(validateSignUpInput({ ...goodSignUp, username: "admin" })).toBe(
      "usernameUnavailable",
    );
  });

  it.each(["", "   ", "nobody", "@b.co", "a@"])("rejects the address %o", (email) => {
    expect(validateSignUpInput({ ...goodSignUp, email })).toBe("invalidEmail");
  });

  it("reports a short password as short", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH - 1);
    expect(validateSignUpInput({ ...goodSignUp, password: pw, confirm: pw })).toBe(
      "passwordTooShort",
    );
  });

  it("reports mismatched confirmation", () => {
    expect(validateSignUpInput({ ...goodSignUp, confirm: "different" })).toBe(
      "passwordMismatch",
    );
  });

  it("checks fields top-to-bottom: username before email", () => {
    expect(validateSignUpInput({ username: "", email: "", password: "", confirm: "" })).toBe(
      "usernameInvalid",
    );
  });

  it("checks email before password", () => {
    expect(
      validateSignUpInput({ username: "sara_a", email: "bad", password: "x", confirm: "y" }),
    ).toBe("invalidEmail");
  });
});

describe("validateResetInput", () => {
  it("accepts a plausible address — Supabase decides whether it has an account", () => {
    expect(validateResetInput("a@b.co")).toBeNull();
    expect(validateResetInput("  a@b.co  ")).toBeNull();
  });

  it.each(["", "   ", "nobody", "@b.co", "a@"])("rejects the address %o", (email) => {
    expect(validateResetInput(email)).toBe("invalidEmail");
  });
});

describe("validateNewPassword", () => {
  it("accepts a long enough, confirmed password", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH);
    expect(validateNewPassword({ password: pw, confirm: pw })).toBeNull();
  });

  it("reports a short password as short", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH - 1);
    expect(validateNewPassword({ password: pw, confirm: pw })).toBe("passwordTooShort");
  });

  it("reports mismatched confirmation", () => {
    expect(validateNewPassword({ password: "hunter22", confirm: "hunter23" })).toBe(
      "passwordMismatch",
    );
  });

  it("checks length before confirmation", () => {
    expect(validateNewPassword({ password: "x", confirm: "y" })).toBe("passwordTooShort");
  });
});

describe("validateSignInInput", () => {
  it("accepts any non-empty pair — the server decides if they match", () => {
    expect(validateSignInInput("sara_a", "x")).toBeNull();
    expect(validateSignInInput("a@b.co", "x")).toBeNull();
  });

  it.each([
    ["", "hunter2"],
    ["a@b.co", ""],
    ["   ", "hunter2"],
  ])("rejects (%o, %o) without hinting which half was wrong", (identifier, password) => {
    expect(validateSignInInput(identifier, password)).toBe("invalidCredentials");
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
