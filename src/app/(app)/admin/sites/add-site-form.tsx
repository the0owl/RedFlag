"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useFormState } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { saveSiteEntry, type SiteFormState } from "@/lib/admin/site-actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PendingButton } from "./pending-button";
import { problemText } from "./problem-text";

/**
 * The add/update form at the top of the registry page.
 *
 * `prefill` comes from the "not registered yet" list, so clicking a domain there
 * lands here with the fields filled in. The inputs are uncontrolled, so the page
 * remounts this component when the prefill changes (see the `key` at the call
 * site) — that is also what clears a stale value after a save.
 */
export function AddSiteForm({
  prefill,
}: {
  prefill?: { name: string; siteUrl: string };
}) {
  const prefilled = Boolean(prefill);
  const t = useI18n().dict.admin.sites;
  const router = useRouter();
  const [state, formAction] = useFormState<SiteFormState, FormData>(
    saveSiteEntry,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the fields after a successful save so the next site starts empty.
  // Keyed on `state` identity, not `state.saved`, so two saves in a row both
  // reset rather than the second being swallowed as "no change".
  //
  // `reset()` restores each input to its defaultValue, which for a prefilled
  // form means the prefill comes straight back. Dropping the `add` param is
  // what actually empties it: the page re-renders with no prefill, and the
  // `key` at the call site changes, so this component remounts clean.
  useEffect(() => {
    if (!state?.saved) return;
    formRef.current?.reset();
    if (prefilled) router.replace("/admin/sites");
  }, [state, prefilled, router]);

  const error = problemText(t.errors, state?.error);

  return (
    <form ref={formRef} action={formAction} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="name">{t.nameLabel}</Label>
          <Input
            id="name"
            name="name"
            defaultValue={prefill?.name ?? ""}
            placeholder={t.namePlaceholder}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="site_url">{t.siteUrlLabel}</Label>
          <Input
            id="site_url"
            name="site_url"
            dir="ltr"
            defaultValue={prefill?.siteUrl ?? ""}
            placeholder={t.siteUrlPlaceholder}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="tos_url">{t.tosUrlLabel}</Label>
          <Input
            id="tos_url"
            name="tos_url"
            dir="ltr"
            placeholder={t.tosUrlPlaceholder}
          />
          <p className="text-xs text-muted-foreground">{t.tosUrlHint}</p>
        </div>
      </div>

      {error && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      {state?.saved && (
        <p className="flex items-center gap-2 text-sm text-[hsl(var(--risk-low))]">
          <Check className="h-4 w-4 shrink-0" />
          {t.saved}
        </p>
      )}

      <PendingButton label={t.add} />
    </form>
  );
}
