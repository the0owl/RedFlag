import type { AppUser, ProRequest } from "@/lib/types";

/**
 * Why a user may not apply for Pro. `null` from `canRequestPro` means they may.
 *
 * Shared by the plan card and `submitProRequest` so the button and the server
 * cannot disagree: the UI hides the button for the same reason the action
 * refuses the submission.
 */
export type ProRequestBlock = "notEligible" | "alreadyPending";

export function canRequestPro(
  user: AppUser,
  latest: ProRequest | null,
): ProRequestBlock | null {
  // Superadmins already have unlimited access; Pro users have nothing to ask for.
  if (user.role === "superadmin" || user.is_pro) return "notEligible";
  if (latest?.status === "pending") return "alreadyPending";
  // A refusal is silent and carries no cooldown, by decision. If that needs to
  // change, a "N days since decided_at" clause goes here and nowhere else.
  return null;
}
