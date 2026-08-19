import type { Dictionary } from "@/i18n";

/**
 * The auth server actions return either a dictionary key — a failure we have
 * localized copy for — or Supabase's own English message, for one we haven't
 * seen. Resolve the first kind; pass the second through unchanged, since bad
 * copy beats a form that fails silently.
 */
export function authErrorText(
  t: Dictionary["auth"],
  code: string | undefined,
): string | null {
  if (!code) return null;
  return code in t ? t[code as keyof typeof t] : code;
}

/** Inline form error, styled to the app's high-risk colour. */
export function AuthError({ message }: { message: string }) {
  return (
    <p
      className="rounded-lg bg-[hsl(var(--risk-high)/0.1)] px-3 py-2 text-sm text-[hsl(var(--risk-high))]"
      role="alert"
    >
      {message}
    </p>
  );
}
