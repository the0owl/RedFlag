/**
 * Turning Supabase auth failures into something a bilingual UI can show.
 *
 * Kept pure and free of Supabase imports so it can be unit-tested directly.
 * Recognized failures become dictionary keys under `auth`; anything we don't
 * recognize is passed through as Supabase's own English text, which is worse
 * copy but far better than a blank form.
 */

import { normalizeUsername, isReservedUsername } from "@/lib/account/username";

/** Supabase's own floor for password length. Mirrored so the form agrees. */
export const PASSWORD_MIN_LENGTH = 6;

/** Failures the auth forms have localized copy for. */
export type AuthErrorCode =
  | "invalidCredentials"
  | "invalidEmail"
  | "passwordTooShort"
  | "usernameInvalid"
  | "usernameUnavailable"
  | "passwordMismatch"
  | "emailInUse"
  | "emailRateLimited"
  | "emailSendFailed"
  | "emailNotConfirmed"
  | "resetUnavailable"
  | "resetExpired"
  | "unknownError";

/**
 * Deliberately permissive: Supabase does the authoritative check, and a strict
 * client-side pattern is a reliable way to reject valid addresses.
 */
function looksLikeEmail(email: string): boolean {
  const at = email.indexOf("@");
  return at > 0 && at < email.length - 1;
}

export interface SignUpInput {
  username: string;
  email: string;
  password: string;
  confirm: string;
}

/**
 * Sign-up can be specific about what's wrong, because there's no account to
 * leak information about yet. Checks run in on-screen order so the reported
 * error is always the topmost bad field. The async "is this username taken?"
 * check lives in the action, which has the database.
 */
export function validateSignUpInput(input: SignUpInput): AuthErrorCode | null {
  const username = normalizeUsername(input.username);
  if (username === null) return "usernameInvalid";
  if (isReservedUsername(username)) return "usernameUnavailable";
  if (!looksLikeEmail(input.email.trim())) return "invalidEmail";
  if (input.password.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  if (input.password !== input.confirm) return "passwordMismatch";
  return null;
}

/**
 * Sign-in stays vague on purpose — saying which half was wrong tells an
 * attacker which accounts exist. `identifier` is a username or an email.
 */
export function validateSignInInput(
  identifier: string,
  password: string,
): AuthErrorCode | null {
  if (!identifier.trim() || !password) return "invalidCredentials";
  return null;
}

/** A reset request only needs a plausible address; the mailer decides the rest. */
export function validateResetInput(email: string): AuthErrorCode | null {
  if (!looksLikeEmail(email.trim())) return "invalidEmail";
  return null;
}

/**
 * Setting a password from a recovery link. Unlike a change from the profile
 * there is no current password to compare against — possession of the mailed
 * link is the proof — so only length and confirmation are checkable here.
 */
export function validateNewPassword(input: {
  password: string;
  confirm: string;
}): AuthErrorCode | null {
  if (input.password.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  if (input.password !== input.confirm) return "passwordMismatch";
  return null;
}

const BY_CODE: Record<string, AuthErrorCode> = {
  email_address_invalid: "invalidEmail",
  validation_failed: "invalidEmail",
  weak_password: "passwordTooShort",
  user_already_exists: "emailInUse",
  email_exists: "emailInUse",
  over_email_send_rate_limit: "emailRateLimited",
  over_request_rate_limit: "emailRateLimited",
  email_not_confirmed: "emailNotConfirmed",
  // The built-in mailer only delivers to the project's org team; every other
  // recipient comes back as "not authorized".
  email_address_not_authorized: "emailSendFailed",
};

const BY_MESSAGE: Array<[RegExp, AuthErrorCode]> = [
  [/rate limit/i, "emailRateLimited"],
  [/error sending/i, "emailSendFailed"],
  [/not authorized/i, "emailSendFailed"],
  [/not confirmed/i, "emailNotConfirmed"],
  [/already registered|already exists/i, "emailInUse"],
  [/password should be at least|password is too weak/i, "passwordTooShort"],
  [/validate email|invalid email|email address .* is invalid/i, "invalidEmail"],
];

/**
 * @returns a dictionary key under `auth`, or Supabase's raw message when the
 * failure is one we haven't seen before.
 */
export function mapAuthError(error: {
  code?: string;
  message: string;
}): AuthErrorCode | string {
  const message = error.message.trim();

  // `unexpected_failure` is a catch-all, so its message is the only signal
  // worth reading — match on that before trusting the code.
  if (error.code && error.code !== "unexpected_failure") {
    const known = BY_CODE[error.code];
    if (known) return known;
  }

  for (const [pattern, code] of BY_MESSAGE) {
    if (pattern.test(message)) return code;
  }

  return message || "unknownError";
}
