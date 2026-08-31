import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import type { AppUser } from "@/lib/types";
import { BackButton } from "@/components/layout/back-button";
import { RequestCard } from "./request-card";

export const dynamic = "force-dynamic";

export default async function ProRequestsPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "superadmin") redirect("/");

  const { dict, locale } = getServerI18n();
  const t = dict.admin.proRequests;
  const db = getDb();
  const all = await db.listProRequests();

  // listProRequests is newest-first like every other list method. The queue is
  // reversed so the longest wait is at the top; history keeps newest-first.
  const pending = all.filter((r) => r.status === "pending").reverse();
  const decided = all.filter((r) => r.status !== "pending");

  // One lookup per distinct user across both lists, so a card can show the
  // applicant's email and who decided it.
  const ids = new Set<string>();
  for (const r of all) {
    ids.add(r.user_id);
    if (r.decided_by) ids.add(r.decided_by);
  }
  const people = new Map<string, AppUser>();
  await Promise.all(
    [...ids].map(async (id) => {
      const found = await db.getUserById(id);
      if (found) people.set(id, found);
    }),
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-12">
      <BackButton href="/admin" />
      <h1 className="text-2xl font-semibold tracking-tight">{t.navTitle}</h1>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">{t.queue}</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.emptyQueue}</p>
        ) : (
          pending.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              applicant={people.get(r.user_id) ?? null}
              decidedBy={null}
              dict={dict}
              locale={locale}
            />
          ))
        )}
      </section>

      {decided.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">
            {t.history}
          </h2>
          {decided.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              applicant={people.get(r.user_id) ?? null}
              decidedBy={
                r.decided_by ? (people.get(r.decided_by) ?? null) : null
              }
              dict={dict}
              locale={locale}
            />
          ))}
        </section>
      )}
    </div>
  );
}
