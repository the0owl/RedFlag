"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { APP_URL } from "@/lib/env";
import { MOCK_SESSION_COOKIE } from "./session";

export interface AuthState {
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

export async function signOut(): Promise<void> {
  if (usingMockDb()) {
    cookies().delete(MOCK_SESSION_COOKIE);
  } else {
    const supabase = createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
