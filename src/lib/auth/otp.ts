/**
 * Email OTP code handling. Kept separate from the auth server actions so the
 * parsing rules are unit-testable without a Supabase client.
 */

const OTP_LENGTH = 6;

/**
 * Normalize a user-entered OTP code, or return null when it is not a valid
 * six-digit code.
 *
 * Tolerates the two things people actually do: pasting a grouped code
 * ("123 456", "123-456"), and typing on an Arabic-Indic keypad — this app
 * ships an Arabic locale, and Supabase only accepts ASCII digits.
 *
 * Deliberately conservative: only whitespace and hyphens are stripped, so
 * "abc123456" is rejected rather than silently salvaged.
 */
export function normalizeOtpCode(raw: string): string | null {
  const ascii = raw.replace(/[٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    // Arabic-Indic starts at U+0660, extended (Persian) at U+06F0.
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });

  const compact = ascii.replace(/[\s-]/g, "");
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(compact) ? compact : null;
}
