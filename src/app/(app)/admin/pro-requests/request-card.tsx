import type { Dictionary } from "@/i18n";
import type { AppUser, ProRequest } from "@/lib/types";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";
import { acceptProRequest, refuseProRequest } from "@/lib/pro/admin-actions";
import { Card, CardContent } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";

/** One answer, or an em dash when the applicant skipped an optional field. */
function Answer({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm">{value?.trim() ? value : "—"}</dd>
    </div>
  );
}

export function RequestCard({
  request,
  applicant,
  decidedBy,
  dict,
  locale,
}: {
  request: ProRequest;
  applicant: AppUser | null;
  decidedBy: AppUser | null;
  dict: Dictionary;
  locale: string;
}) {
  const t = dict.admin.proRequests;
  const p = dict.pro;
  const pending = request.status === "pending";
  // The stored answers are `string`, not the option unions: a row written before
  // an option was renamed still renders something instead of `undefined`.
  const kindLabel =
    p.kinds[request.applicant_kind as keyof typeof p.kinds] ??
    request.applicant_kind;
  const sourceLabel =
    p.sources[request.found_us_on as keyof typeof p.sources] ??
    request.found_us_on;
  const audienceLabel = request.audience_size
    ? (p.audiences[request.audience_size as keyof typeof p.audiences] ??
      request.audience_size)
    : null;
  const useLabel = request.intended_use
    ? (p.uses[request.intended_use as keyof typeof p.uses] ??
      request.intended_use)
    : null;

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-medium">{request.full_name}</p>
            <p className="text-sm text-muted-foreground">
              {applicant?.email ?? "—"}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {interpolate(t.sent, {
              date: formatDate(request.created_at, locale),
            })}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Answer label={p.kind} value={kindLabel} />
          <Answer label={p.foundUs} value={sourceLabel} />
          <Answer label={p.audience} value={audienceLabel} />
          <Answer label={p.country} value={request.country} />
          <Answer label={p.intendedUse} value={useLabel} />
          <Answer
            label={t.accountAge}
            value={applicant ? formatDate(applicant.created_at, locale) : null}
          />
        </dl>

        {request.profile_url ? (
          <a
            href={request.profile_url}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="block truncate text-sm text-primary underline"
          >
            {request.profile_url}
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">{t.noLink}</p>
        )}

        {request.pitch && (
          <p className="whitespace-pre-wrap rounded-[8px] bg-muted p-3 text-sm">
            {request.pitch}
          </p>
        )}

        {pending ? (
          <div className="flex flex-wrap gap-2">
            {/* The inline "use server" closures bind the request id without a
                hidden input — this is a server component, so the id never goes
                out over the wire. */}
            <form
              action={async () => {
                "use server";
                await acceptProRequest(request.id);
              }}
            >
              <PendingButton label={t.accept} />
            </form>
            <form
              action={async () => {
                "use server";
                await refuseProRequest(request.id);
              }}
            >
              <PendingButton label={t.refuse} variant="outline" />
            </form>
          </div>
        ) : (
          <div className="space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
            <p>
              {interpolate(t.decided, {
                status: request.status === "accepted" ? t.accepted : t.refused,
                who: decidedBy?.email ?? "—",
                date: request.decided_at
                  ? formatDate(request.decided_at, locale)
                  : "—",
              })}
            </p>
            {request.grant_starts_at && request.grant_ends_at && (
              <p>
                {interpolate(t.grantWindow, {
                  start: formatDate(request.grant_starts_at, locale),
                  end: formatDate(request.grant_ends_at, locale),
                })}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
