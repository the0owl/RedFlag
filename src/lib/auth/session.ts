import { cookies } from "next/headers";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppUser } from "@/lib/types";

export const MOCK_SESSION_COOKIE = "redflag_session";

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
    return db.getUserById(uid);
  }

  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  return db.ensureUser({ id: user.id, email: user.email });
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
