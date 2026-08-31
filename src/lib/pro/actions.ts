"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { canRequestPro, type ProRequestBlock } from "./guards";
import { validateProRequest, type ProRequestProblem } from "./validate";

/**
 * The applicant's side of a Pro request: submit one, and acknowledge the toast
 * that says it was accepted.
 *
 * Like the site-registry actions, these return codes rather than redirecting —
 * the dialog shows the failure next to the field the applicant typed. Every
 * guard is re-checked here because the dialog can be stale (Pro granted by the
 * toggle since the page loaded) or bypassed entirely.
 */
export interface ProRequestState {
  error?: ProRequestProblem | ProRequestBlock | "failed";
  /** Set on success so the dialog can close itself. */
  sent?: boolean;
}

export async function submitProRequest(
  _prev: ProRequestState,
  formData: FormData,
): Promise<ProRequestState> {
  const user = await requireSession();
  const db = getDb();

  const latest = await db.getLatestProRequest(user.id);
  const blocked = canRequestPro(user, latest);
  if (blocked) return { error: blocked };

  const validated = validateProRequest({
    full_name: formData.get("full_name"),
    applicant_kind: formData.get("applicant_kind"),
    profile_url: formData.get("profile_url"),
    found_us_on: formData.get("found_us_on"),
    audience_size: formData.get("audience_size"),
    country: formData.get("country"),
    intended_use: formData.get("intended_use"),
    pitch: formData.get("pitch"),
  });
  if (!validated.ok) return { error: validated.problem };

  try {
    await db.createProRequest({ user_id: user.id, ...validated.answers });
  } catch (err) {
    // The partial unique index is the authority on "one open request": two tabs
    // can both pass the check above, and only one insert survives. Report the
    // same code the check would have, not a 500.
    if ((err as { code?: string }).code === "23505") {
      return { error: "alreadyPending" };
    }
    console.error("[pro] request failed:", errMsg(err));
    return { error: "failed" };
  }

  revalidatePath("/profile");
  // The home page carries the same ask, so it has to flip to "under review" too.
  revalidatePath("/");
  return { sent: true };
}

/**
 * Clear the one-shot accept notice. Called by the toast component after it has
 * fired, so the message appears exactly once and never again — including after
 * a refresh, since the flag lives on the user row rather than in the client.
 */
export async function acknowledgeProNotice(): Promise<void> {
  const user = await requireSession();
  if (!user.pro_notice_pending) return;
  try {
    await getDb().updateUser(user.id, { pro_notice_pending: false });
  } catch (err) {
    // A failure here means the applicant sees the toast twice. Not worth
    // surfacing to them, worth seeing in the logs.
    console.error("[pro] acknowledge failed:", errMsg(err));
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
