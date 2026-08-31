// Central place that decides whether each external service runs in
// LIVE mode (real keys present) or MOCK mode (no keys -> in-memory / canned).

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";

/**
 * Email + password sign-in & sign-up.
 *
 * Whether this needs an SMTP provider depends on Authentication → Providers →
 * Email → "Confirm email" in the Supabase dashboard:
 *   - OFF (the current setting): `signUp` returns a session immediately and no
 *     mail is sent, so the flow works with no mail provider. Addresses go
 *     unverified, which is the trade for not putting the built-in mailer's
 *     ~2/hour cap on the sign-up path.
 *   - ON: the account is created but the session is withheld until the emailed
 *     link is clicked, so mail delivery is on the critical path. Configure
 *     custom SMTP before turning it back on.
 * `signUpWithPassword` handles both, so flipping the setting needs no code
 * change.
 */
export const EMAIL_AUTH_ENABLED: boolean = true;

/**
 * Email OTP (six-digit code) sign-in, which doubles as sign-up. Off until a
 * custom SMTP provider is configured, because Supabase's built-in mailer is
 * capped at ~2 messages/hour and only delivers to addresses on the project's
 * org team — every other recipient fails with "Email address not authorized".
 *
 * Before flipping this to `true`:
 *   1. Configure custom SMTP (Resend, SES, Postmark…) in the Supabase dashboard.
 *   2. Edit the Magic Link email template to include `{{ .Token }}` — the
 *      default template carries only a link, so there would be no code to type.
 */
export const OTP_AUTH_ENABLED: boolean = false;

/** True when Supabase URL + anon key are configured. */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/** True when the Supabase service-role key is available (server only). */
export function hasServiceRole(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Self-serve Pro checkout. Off until the Stripe account is ready: the upgrade
 * button then shows a "coming soon" message instead of starting a payment, and
 * `startCheckout` refuses to run server-side so a hand-crafted POST can't grant
 * Pro either. Nothing else is disabled — the superadmin Pro toggle in
 * `/admin`, the Stripe webhook and the cancel/resume/portal actions all stay
 * live. Flip this to `true` once the Stripe keys and price ID are in place.
 */
export const PRO_CHECKOUT_ENABLED: boolean = false;

/** True when Stripe is configured for real checkout. */
export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRO_PRICE_ID,
  );
}

/** Optional AI fallback from env (admin panel settings take priority). */
export function envAiConfig() {
  const base = process.env.AI_BASE_URL;
  const model = process.env.AI_MODEL_NAME;
  const key = process.env.AI_API_KEY;
  // Optional: a second model on the same provider, tried when the first fails.
  const fallbackModel = process.env.AI_MODEL_NAME_SECONDARY?.trim() || null;
  if (base && model && key) {
    return { baseUrl: base, model, apiKey: key, fallbackModel };
  }
  return null;
}

export const PRO_PRICE_DISPLAY = "$3.99";
export const FREE_CREDITS_DEFAULT = 3;
export const SUPERADMIN_CREDITS = 999999;
