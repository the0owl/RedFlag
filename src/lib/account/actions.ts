"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession, MOCK_SESSION_COOKIE } from "@/lib/auth/session";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeUsername, isReservedUsername } from "@/lib/account/username";
import {
  validatePasswordChange,
  matchesDeleteConfirmation,
  type PasswordChangeError,
} from "@/lib/account/validate";
import { cancelSubscription } from "@/lib/billing/actions";

export interface UsernameState {
  error?: "usernameInvalid" | "usernameUnavailable";
  saved?: boolean;
}
export interface PasswordState {
  error?: PasswordChangeError | "wrongCurrentPassword" | "notAvailable";
  saved?: boolean;
}
export interface DeleteState {
  error?: "confirmMismatch" | "cannotDeleteAdmin" | "failed";
}

/** Set or change the current user's username. */
export async function saveUsername(
  _prev: UsernameState,
  formData: FormData,
): Promise<UsernameState> {
  const user = await requireSession();
  const normalized = normalizeUsername(formData.get("username"));
  if (normalized === null) return { error: "usernameInvalid" };
  if (isReservedUsername(normalized)) return { error: "usernameUnavailable" };

  const result = await getDb().setUsername(user.id, normalized);
  if (!result.ok) return { error: "usernameUnavailable" };

  revalidatePath("/profile");
  revalidatePath("/");
  return { saved: true };
}

/** Change password, re-authenticating with the current one first. */
export async function changePassword(
  _prev: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  const user = await requireSession();
  if (usingMockDb()) return { error: "notAvailable" };

  const current = String(formData.get("current") || "");
  const next = String(formData.get("next") || "");
  const confirm = String(formData.get("confirm") || "");

  const invalid = validatePasswordChange({ current, next, confirm });
  if (invalid) return { error: invalid };

  // Verify the current password against a throwaway client so the live session
  // cookie is not rotated by the check. updateUser({ password }) does NOT
  // require the old password, so without this a stolen cookie could lock the
  // owner out.
  const { createClient } = await import("@supabase/supabase-js");
  const probe = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: reauthError } = await probe.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (reauthError) return { error: "wrongCurrentPassword" };

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: "wrongCurrentPassword" };

  return { saved: true };
}

/** Close the account. Cancels billing first, then soft-deletes the record. */
export async function deleteAccount(
  _prev: DeleteState,
  formData: FormData,
): Promise<DeleteState> {
  const user = await requireSession();
  if (user.role === "superadmin") return { error: "cannotDeleteAdmin" };

  const typed = String(formData.get("confirm") || "");
  if (!matchesDeleteConfirmation(typed, user.email)) {
    return { error: "confirmMismatch" };
  }

  // Cancel Stripe FIRST. Closing the account and then failing to cancel would
  // leave a subscription billing a customer who can no longer sign in.
  if (!usingMockDb() && user.stripe_subscription_id) {
    try {
      await cancelSubscription();
    } catch {
      return { error: "failed" };
    }
  }

  // Soft delete: keep the row (invoices stay linked for accounting, and a
  // mistaken close is reversible) but stamp deleted_at, free the username for
  // reuse, and strip the plan. getSession/sign-in gate on deleted_at, so the
  // account is locked out. The Supabase auth identity is left in place — no
  // destructive admin cascade, no reliance on an FK.
  const updated = await getDb().updateUser(user.id, {
    deleted_at: new Date().toISOString(),
    username: null,
    is_pro: false,
    scan_credits: 0,
    subscription_status: "canceled",
    cancel_at_period_end: false,
    current_period_end: null,
    stripe_subscription_id: null,
  });
  if (!updated) return { error: "failed" };

  if (usingMockDb()) {
    cookies().delete(MOCK_SESSION_COOKIE);
  } else {
    await createSupabaseServerClient().auth.signOut();
  }

  redirect("/login");
}
