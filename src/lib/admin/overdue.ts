import type { AppUser } from "@/lib/types";

/**
 * Manual Pro grants that have run out and are still active.
 *
 * Nothing expires a grant automatically — deliberately, to avoid a scheduler —
 * so this predicate is the whole enforcement mechanism: /admin lists these and
 * the superadmin revokes with the existing toggle. It is also exactly the
 * predicate a cron job would run, if that ever becomes worthwhile.
 *
 * Computed from the `listUsers()` result the admin page already fetches, so it
 * costs no extra query. Longest overdue first — that is the order to act in.
 */
export function overdueGrants(
  users: AppUser[],
  now: Date = new Date(),
): AppUser[] {
  const cutoff = now.getTime();
  return users
    .filter((u) => {
      if (!u.is_pro || u.deleted_at) return false;
      // Superadmins are unlimited by role, never by grant.
      if (u.role === "superadmin") return false;
      if (!u.pro_grant_ends_at) return false;
      const ends = new Date(u.pro_grant_ends_at).getTime();
      return Number.isFinite(ends) && ends <= cutoff;
    })
    .sort((a, b) =>
      (a.pro_grant_ends_at ?? "").localeCompare(b.pro_grant_ends_at ?? ""),
    );
}
