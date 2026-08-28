import { cookies } from "next/headers";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeUsername, isReservedUsername } from "@/lib/account/username";
import type { AppUser } from "@/lib/types";

export const MOCK_SESSION_COOKIE = "itsflag_session";

/**
 * Resolve the current signed-in user, or null.
 * - Mock mode: reads the demo session cookie.
 * - Live mode: reads the Supabase auth user and ensures a `users` row.
 */
export async function getSession(): Promise<AppUser | null> {
  const db = getDb();

  if (usingMockDb()) {
    const uid = cookies().get(MOCK_SESSION_COOKIE)?.value;
    if (!uid) return null;
    const user = await db.getUserById(uid);
    // A closed account keeps its row (soft delete) but must not resolve to a
    // live session — treat it as signed out.
    return user && !user.deleted_at ? user : null;
  }

  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  // user_metadata is user-controlled, so re-validate on the way into our table
  // (a client could write username: "admin" through the JS API).
  const claimed = normalizeUsername(user.user_metadata?.username);
  const username = claimed && !isReservedUsername(claimed) ? claimed : null;
  const appUser = await db.ensureUser({ id: user.id, email: user.email, username });
  // Soft-deleted accounts stay in the table for billing history but are locked
  // out: the identity may still authenticate, so the gate lives here.
  return appUser.deleted_at ? null : appUser;
}

/** Like getSession but throws if unauthenticated (for server actions). */
export async function requireSession(): Promise<AppUser> {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHENTICATED");
  return session;
}

/** Throws unless the current user is a superadmin. */
export async function requireSuperadmin(): Promise<AppUser> {
  const session = await requireSession();
  if (session.role !== "superadmin") throw new Error("FORBIDDEN");
  return session;
}

/**
 * The auth providers on the current identity (e.g. ["email"], ["google"]).
 * Mock mode has password login, so it reports ["email"]. Used to decide whether
 * the password card can offer a change — a Google-only account has no password.
 */
export async function getAuthProviders(): Promise<string[]> {
  if (usingMockDb()) return ["email"];
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return (user?.app_metadata?.providers as string[] | undefined) ?? [];
}
