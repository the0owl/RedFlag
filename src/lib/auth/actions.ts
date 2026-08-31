"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { APP_URL } from "@/lib/env";
import { normalizeUsername } from "@/lib/account/username";
import {
  MOCK_SESSION_COOKIE,
  RECOVERY_COOKIE,
  RECOVERY_COOKIE_PATH,
  getSession,
} from "./session";
import { normalizeOtpCode } from "./otp";
import {
  mapAuthError,
  validateNewPassword,
  validateResetInput,
  validateSignInInput,
  validateSignUpInput,
} from "./errors";

export interface AuthState {
  error?: string;
  /**
   * Sign-up created the account but Supabase withheld the session pending
   * email confirmation. The form shows a "check your inbox" notice instead of
   * navigating, because there is nothing to navigate to yet.
   */
  pendingConfirmation?: boolean;
  /** A password-recovery link is out; the form shows a sent notice. */
  resetSent?: boolean;
  /** Address the confirmation or recovery mail went to, echoed back in that notice. */
  email?: string;
}

/**
 * OTP is two round-trips, so its state carries the step (`sent`) and the
 * address the code went to — the code-entry form posts that address back.
 */
export interface OtpState {
  sent?: boolean;
  email?: string;
  error?: string;
}

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

function setMockSession(uid: string) {
  cookies().set(MOCK_SESSION_COOKIE, uid, COOKIE_OPTS);
}

/**
 * Dev-only quick sign-in used in mock mode.
 *
 * `usingMockDb()` already gates this, but a server action is a callable HTTP
 * endpoint regardless of whether any page renders its button, so a
 * misconfigured production deploy that fell back to the mock database would
 * expose one-click sign-in as `seed-superadmin`. The environment check makes
 * that impossible to reach in a production build, independent of config.
 */
export async function mockSignInAs(kind: "user" | "admin"): Promise<void> {
  if (process.env.NODE_ENV === "production") return;
  if (!usingMockDb()) return;
  setMockSession(kind === "admin" ? "seed-superadmin" : "seed-demo");
  redirect("/");
}

export async function signInWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const identifier = String(formData.get("identifier") || "").trim();
  const password = String(formData.get("password") || "");
  const invalid = validateSignInInput(identifier, password);
  if (invalid) return { error: invalid };

  // A username has no "@" (enforced by the charset). Resolve it to an email;
  // an unknown one returns the same vague error as a wrong password.
  let email = identifier;
  if (!identifier.includes("@")) {
    const found = await getDb().getUserByUsername(identifier);
    if (!found) return { error: "invalidCredentials" };
    email = found.email;
  }

  // A closed account keeps its auth identity, so block it here with the same
  // vague error rather than letting it authenticate into a locked-out session.
  const account = await getDb().getUserByEmail(email);
  if (account?.deleted_at) return { error: "invalidCredentials" };

  if (usingMockDb()) {
    const user = await getDb().getUserByEmail(email);
    if (!user) return { error: "invalidCredentials" };
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const mapped = mapAuthError(error);
    const nameable = mapped === "emailNotConfirmed" || mapped === "emailRateLimited";
    return { error: nameable ? mapped : "invalidCredentials" };
  }
  redirect("/");
}

export async function signUpWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  // "Use a different email" on the confirmation notice clears back to a blank
  // form. Derived from the server state so there is no client copy to drift.
  if (formData.get("intent") === "restart") return {};

  const username = String(formData.get("username") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");

  const invalid = validateSignUpInput({ username, email, password, confirm });
  if (invalid) return { error: invalid };

  // Availability checks need the database, so they run here rather than in the
  // pure validator — and before signUp, so a rejected submission never leaves
  // a half-made auth user behind. Username first, matching the field order.
  const normalized = normalizeUsername(username)!; // validated non-null above
  if (await getDb().getUserByUsername(normalized)) {
    return { error: "usernameUnavailable" };
  }
  // A closed account keeps its auth identity, so its address stays taken.
  if (await getDb().getUserByEmail(email)) {
    return { error: "emailInUse" };
  }

  if (usingMockDb()) {
    const user = await getDb().ensureUser({
      id: crypto.randomUUID(),
      email,
      username: normalized,
    });
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${APP_URL}/auth/callback`,
      data: { username: normalized },
    },
  });
  if (error) return { error: mapAuthError(error) };
  // Anti-enumeration: for an address that already has an account, Supabase
  // reports success with a decoy user carrying no identities, and creates
  // nothing. The check above misses those duplicates whose sign-up was never
  // confirmed, since they have no `users` row yet — this catches them, so the
  // form doesn't promise a confirmation mail that will never arrive.
  if (data.user?.identities?.length === 0) return { error: "emailInUse" };
  if (!data.session) return { pendingConfirmation: true, email };
  redirect("/");
}

/**
 * Mail a password-recovery link. It lands on /auth/callback, which exchanges
 * its code for a session and then continues to /reset-password.
 *
 * The reply is the same whether or not the address has an account. Supabase
 * reports success either way, and our own `users` table has no row for a
 * sign-up that was never confirmed — so a "no such account" notice would be
 * wrong for real users, not just unhelpful to probing ones.
 */
export async function requestPasswordReset(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") || "").trim();
  const invalid = validateResetInput(email);
  if (invalid) return { error: invalid };

  // Mock mode has no mailer, so there is no link to follow.
  if (usingMockDb()) return { error: "resetUnavailable" };

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${APP_URL}/auth/callback?next=/reset-password`,
  });
  if (error) return { error: mapAuthError(error) };
  return { resetSent: true, email };
}

/**
 * Set a new password on the session the recovery link created.
 *
 * No current password is asked for — the mailed link is the proof — so the
 * other sessions are signed out once the change lands: a reset prompted by a
 * compromise has to evict whoever prompted it.
 *
 * Which is why the link has to actually be the proof. `getSession()` alone is
 * satisfied by *any* signed-in session, so on a borrowed or stolen cookie this
 * action would set a password its owner doesn't know and then evict the owner
 * from every other session — the exact hole changePassword closes by asking for
 * the current password. The recovery marker is what distinguishes the two: only
 * /auth/callback issues it, only on a code exchange bound for /reset-password,
 * it's HttpOnly and path-scoped so no other page can present it, and it's
 * cleared here so one link sets one password.
 */
export async function resetPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");
  const invalid = validateNewPassword({ password, confirm });
  if (invalid) return { error: invalid };

  if (usingMockDb()) return { error: "resetUnavailable" };

  const jar = cookies();
  // Same reply as an expired link: from the user's side "this link no longer
  // works" is the truth in both cases, and it tells a prober nothing.
  if (!jar.get(RECOVERY_COOKIE)) return { error: "resetExpired" };

  // No session means the link expired or was already spent. Say so, rather
  // than letting updateUser fail with its own untranslated message.
  if (!(await getSession())) return { error: "resetExpired" };

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: mapAuthError(error) };
  // Spend the marker only once the password actually changed, so a rejected
  // password (too short for Supabase's own policy) leaves the link usable.
  jar.delete({ name: RECOVERY_COOKIE, path: RECOVERY_COOKIE_PATH });
  await supabase.auth.signOut({ scope: "others" });
  redirect("/");
}

/**
 * Step 1 of email OTP: mail a six-digit code. `shouldCreateUser` means this
 * single flow covers sign-up and sign-in — a first-time address gets an
 * account, and `getSession`'s `ensureUser` provisions the `users` row on the
 * first authenticated request.
 */
async function sendEmailOtp(
  _prev: OtpState,
  formData: FormData,
): Promise<OtpState> {
  const email = String(formData.get("email") || "").trim();
  if (!email) return { error: "invalidEmail" };

  if (usingMockDb()) {
    // No mail in mock mode; any six-digit code is accepted on the next step.
    return { sent: true, email };
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: `${APP_URL}/auth/callback`,
    },
  });
  if (error) return { error: mapAuthError(error) };
  return { sent: true, email };
}

/** Step 2 of email OTP: exchange the code for a session cookie. */
async function verifyEmailOtp(
  _prev: OtpState,
  formData: FormData,
): Promise<OtpState> {
  const email = String(formData.get("email") || "").trim();
  const code = normalizeOtpCode(String(formData.get("code") || ""));
  if (!email) return { error: "invalidEmail" };
  if (!code) return { sent: true, email, error: "invalidCode" };

  if (usingMockDb()) {
    const db = getDb();
    const existing = await db.getUserByEmail(email);
    const user =
      existing ?? (await db.ensureUser({ id: crypto.randomUUID(), email }));
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: "email",
  });
  if (error) return { sent: true, email, error: "invalidCode" };
  redirect("/");
}

/**
 * Single entry point for the two-step OTP flow, so the client drives both steps
 * with one `useFormState` and there is no client copy of the step to drift out
 * of sync. The submit button's `intent` selects the step; "resend" is just
 * another send, and "restart" clears back to the email prompt.
 */
export async function emailOtpAction(
  prev: OtpState,
  formData: FormData,
): Promise<OtpState> {
  const intent = formData.get("intent");
  if (intent === "restart") return {};
  if (intent === "verify") return verifyEmailOtp(prev, formData);
  return sendEmailOtp(prev, formData);
}

export async function signOut(): Promise<void> {
  if (usingMockDb()) {
    cookies().delete(MOCK_SESSION_COOKIE);
  } else {
    const supabase = createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
