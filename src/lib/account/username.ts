/**
 * The one source of truth for username rules. Pure and Supabase-free so it can
 * be unit-tested and imported by both the client form and server actions.
 *
 * The charset excluding `@` is load-bearing: it is what makes "an identifier
 * containing @ is an email, one without is a username" a total rule with no
 * second reading (see auth sign-in).
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

const USERNAME_RE = /^[A-Za-z0-9_]+$/;

/** Names we keep for ourselves — impersonation risks, not routing ones. */
const RESERVED = new Set([
  "admin",
  "administrator",
  "superadmin",
  "root",
  "support",
  "help",
  "staff",
  "team",
  "security",
  "billing",
  "redflag",
  "official",
  "noreply",
  "system",
  "moderator",
]);

/** Trim, then return the value if 3-30 chars of [A-Za-z0-9_]; else null. */
export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < USERNAME_MIN || trimmed.length > USERNAME_MAX) return null;
  if (!USERNAME_RE.test(trimmed)) return null;
  return trimmed;
}

/** Case-insensitive membership in the reserved list. */
export function isReservedUsername(username: string): boolean {
  return RESERVED.has(username.trim().toLowerCase());
}
