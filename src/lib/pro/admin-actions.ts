"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { addOneMonth } from "./grant";

/**
 * The superadmin's side of a Pro request.
 *
 * Accepting is what grants Pro: it sets `is_pro` — the one access gate — plus
 * the window the overdue banner reads, and arms the applicant's toast. Refusing
 * writes only to the request row: the refusal is silent, by decision.
 *
 * Order matters. The request is decided first, and `decideProRequest` only
 * matches a row that is still pending, so a double click or a stale page cannot
 * grant a second month: the second call finds nothing and returns null before
 * the user is ever touched.
 */
export async function acceptProRequest(id: string): Promise<void> {
  const admin = await requireSuperadmin();
  const db = getDb();

  const now = new Date();
  const starts = now.toISOString();
  const ends = addOneMonth(now).toISOString();

  const decided = await db.decideProRequest(id, {
    status: "accepted",
    decided_by: admin.id,
    grant_starts_at: starts,
    grant_ends_at: ends,
  });
  if (!decided) return;

  await db.updateUser(decided.user_id, {
    is_pro: true,
    pro_granted_at: starts,
    pro_grant_ends_at: ends,
    pro_notice_pending: true,
  });

  revalidatePath("/admin/pro-requests");
  revalidatePath("/admin");
}

export async function refuseProRequest(id: string): Promise<void> {
  const admin = await requireSuperadmin();
  const decided = await getDb().decideProRequest(id, {
    status: "refused",
    decided_by: admin.id,
  });
  if (!decided) return;

  revalidatePath("/admin/pro-requests");
  revalidatePath("/admin");
}
