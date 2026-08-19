"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { APP_URL } from "@/lib/env";
import { MOCK_SESSION_COOKIE } from "./session";
import { normalizeOtpCode } from "./otp";

export interface AuthState {
  error?: string;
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

/** Dev-only quick sign-in used in mock mode. */
export async function mockSignInAs(kind: "user" | "admin"): Promise<void> {
  if (!usingMockDb()) return;
  setMockSession(kind === "admin" ? "seed-superadmin" : "seed-demo");
  redirect("/");
}

export async function signInWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) return { error: "invalidCredentials" };

  if (usingMockDb()) {
    // In mock mode there are no real passwords — match the seeded email.
    const user = await getDb().getUserByEmail(email);
    if (!user) return { error: "invalidCredentials" };
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "invalidCredentials" };
  redirect("/");
}

export async function signUpWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || password.length < 6) return { error: "invalidCredentials" };

  if (usingMockDb()) {
    const db = getDb();
    const existing = await db.getUserByEmail(email);
    const user =
      existing ?? (await db.ensureUser({ id: crypto.randomUUID(), email }));
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${APP_URL}/auth/callback` },
  });
  if (error) return { error: error.message };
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
  if (error) return { error: error.message };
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
