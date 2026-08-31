import { AlertTriangle } from "lucide-react";
import type { AppUser } from "@/lib/types";
import type { Dictionary } from "@/i18n";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";

/**
 * Lists users whose granted month has run out but who still have Pro.
 *
 * Renders nothing when the list is empty, so it costs no vertical space on a
 * normal admin visit. The list is computed by `overdueGrants` from the users the
 * page already fetched — this component only formats it.
 */
export function OverdueBanner({
  users,
  dict,
  locale,
}: {
  users: AppUser[];
  dict: Dictionary["admin"]["proRequests"];
  locale: string;
}) {
  if (users.length === 0) return null;

  return (
    <div className="mb-8 rounded-[12px] border border-[hsl(var(--risk-high)/0.4)] bg-[hsl(var(--risk-high)/0.08)] p-4">
      <p className="flex items-center gap-2 font-medium text-[hsl(var(--risk-high))]">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {dict.overdueTitle}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{dict.overdueBody}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap gap-x-2">
            <span className="truncate font-medium">{u.email}</span>
            <span className="text-muted-foreground">
              {interpolate(dict.overdueEnded, {
                date: u.pro_grant_ends_at
                  ? formatDate(u.pro_grant_ends_at, locale)
                  : "—",
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
