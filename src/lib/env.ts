// Central place that decides whether each external service runs in
// LIVE mode (real keys present) or MOCK mode (no keys -> in-memory / canned).

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";

/**
 * Email + password sign-in & sign-up. Live: Supabase sends no mail for this
 * path as long as "Confirm email" is OFF in Authentication → Providers →
 * Email, so it works without an SMTP provider. The trade-off is that
 * addresses go unverified — OTP below is the path that fixes that.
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
  if (base && model && key) {
    return { baseUrl: base, model, apiKey: key };
  }
  return null;
}

export const PRO_PRICE_DISPLAY = "$3.99";
export const FREE_CREDITS_DEFAULT = 3;
export const SUPERADMIN_CREDITS = 999999;
