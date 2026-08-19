/**
 * Turning Supabase auth failures into something a bilingual UI can show.
 *
 * Kept pure and free of Supabase imports so it can be unit-tested directly.
 * Recognized failures become dictionary keys under `auth`; anything we don't
 * recognize is passed through as Supabase's own English text, which is worse
 * copy but far better than a blank form.
 */

/** Supabase's own floor for password length. Mirrored so the form agrees. */
export const PASSWORD_MIN_LENGTH = 6;

/** Failures the auth forms have localized copy for. */
export type AuthErrorCode =
  | "invalidCredentials"
  | "invalidEmail"
  | "passwordTooShort"
  | "emailInUse"
  | "emailRateLimited"
  | "emailSendFailed"
  | "emailNotConfirmed"
  | "unknownError";

/**
 * Deliberately permissive: Supabase does the authoritative check, and a strict
 * client-side pattern is a reliable way to reject valid addresses.
 */
function looksLikeEmail(email: string): boolean {
  const at = email.indexOf("@");
  return at > 0 && at < email.length - 1;
}

/**
 * Sign-up can be specific about what's wrong, because there's no account to
 * leak information about yet.
 */
export function validateSignUpInput(
  email: string,
  password: string,
): AuthErrorCode | null {
  if (!looksLikeEmail(email.trim())) return "invalidEmail";
  if (password.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  return null;
}

/**
 * Sign-in stays vague on purpose — saying which half was wrong tells an
 * attacker which addresses have accounts.
 */
export function validateSignInInput(
  email: string,
  password: string,
): AuthErrorCode | null {
  if (!email.trim() || !password) return "invalidCredentials";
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
