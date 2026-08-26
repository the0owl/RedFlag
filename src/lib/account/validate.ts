import { PASSWORD_MIN_LENGTH } from "@/lib/auth/errors";

export type PasswordChangeError =
  | "passwordTooShort"
  | "passwordMismatch"
  | "passwordUnchanged";

/**
 * Format checks for a password change, run before the re-auth network call.
 * "Wrong current password" is not here — that verdict comes from Supabase
 * re-authentication in the action, not from anything we can check purely.
 */
export function validatePasswordChange(input: {
  current: string;
  next: string;
  confirm: string;
}): PasswordChangeError | null {
  if (input.next.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  if (input.next !== input.confirm) return "passwordMismatch";
  if (input.next === input.current) return "passwordUnchanged";
  return null;
}

/** The delete guard: typed confirmation must equal the account email. */
export function matchesDeleteConfirmation(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase();
}
