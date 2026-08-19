// Central place that decides whether each external service runs in
// LIVE mode (real keys present) or MOCK mode (no keys -> in-memory / canned).

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";

/**
 * Email/password sign-in & sign-up are hidden in the UI until a custom domain
 * + email provider (Resend SMTP) is set up so verification mails can be sent.
 * Until then the site is Google-only. The form, its server actions, and all
 * copy are kept intact — flip this to `true` to restore email auth everywhere.
 */
export const EMAIL_AUTH_ENABLED: boolean = false;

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
