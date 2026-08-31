"use client";

import { useEffect, useState } from "react";
import { useFormState } from "react-dom";
import { AlertCircle } from "lucide-react";
import { submitProRequest, type ProRequestState } from "@/lib/pro/actions";
import {
  APPLICANT_KINDS,
  AUDIENCE_SIZES,
  FOUND_US_OPTIONS,
  INTENDED_USES,
  KINDS_NEEDING_URL,
  PITCH_MAX,
  type ApplicantKind,
} from "@/lib/pro/options";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { proProblemText } from "./pro-problem-text";

/** Native select styled like the studio page's — the project has no shadcn select. */
const SELECT_CLASS =
  "h-9 w-full rounded-[8px] border border-border bg-background px-2 text-sm";

/**
 * The Pro application form, in a dialog.
 *
 * The profile-URL field appears only for the roles that must supply one, and its
 * label names what is wanted ("Link to your blog" for a blogger), because a
 * generic "URL" field is what makes people paste the wrong thing. The dialog
 * closes itself on success; whatever rendered the trigger re-renders as "under
 * review" because the action revalidates `/` and `/profile`.
 *
 * `variant` lets the caller decide how loud the trigger is: the plan card on
 * /profile makes the ask primary, and so does the home-page band.
 */
export function ProRequestDialog({
  variant = "default",
}: {
  variant?: "default" | "outline";
}) {
  const { dict } = useI18n();
  const t = dict.pro;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ApplicantKind>("person");
  const [pitchLength, setPitchLength] = useState(0);
  const [state, formAction] = useFormState<ProRequestState, FormData>(
    submitProRequest,
    {},
  );

  useEffect(() => {
    if (state?.sent) setOpen(false);
  }, [state]);

  const needsUrl = KINDS_NEEDING_URL.includes(kind);
  const urlLabel =
    kind === "blogger"
      ? t.profileUrlBlog
      : kind === "influencer"
        ? t.profileUrlAccount
        : t.profileUrlOther;
  const error = proProblemText(t.errors, state?.error);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant={variant}>
          {dict.profile.askForPro}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.intro}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pro-full-name">{t.fullName}</Label>
            <Input
              id="pro-full-name"
              name="full_name"
              placeholder={t.fullNamePlaceholder}
              required
              maxLength={80}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pro-kind">{t.kind}</Label>
            <select
              id="pro-kind"
              name="applicant_kind"
              className={SELECT_CLASS}
              value={kind}
              onChange={(e) => setKind(e.target.value as ApplicantKind)}
            >
              {APPLICANT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t.kinds[k]}
                </option>
              ))}
            </select>
          </div>

          {needsUrl && (
            <div className="space-y-1.5">
              <Label htmlFor="pro-url">{urlLabel}</Label>
              <Input
                id="pro-url"
                name="profile_url"
                type="url"
                inputMode="url"
                dir="ltr"
                placeholder={t.profileUrlPlaceholder}
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="pro-found-us">{t.foundUs}</Label>
            <select
              id="pro-found-us"
              name="found_us_on"
              className={SELECT_CLASS}
              defaultValue=""
              required
            >
              <option value="" disabled>
                {t.notChosen}
              </option>
              {FOUND_US_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {t.sources[s]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pro-audience">{t.audience}</Label>
            <select
              id="pro-audience"
              name="audience_size"
              className={SELECT_CLASS}
              defaultValue=""
            >
              <option value="">—</option>
              {AUDIENCE_SIZES.map((a) => (
                <option key={a} value={a}>
                  {t.audiences[a]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pro-country">{t.country}</Label>
            <Input
              id="pro-country"
              name="country"
              // Not forced to ltr: an Arabic speaker may type "مصر" or "Egypt",
              // and "auto" lays out whichever they chose correctly.
              dir="auto"
              placeholder={t.countryPlaceholder}
              maxLength={56}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pro-use">{t.intendedUse}</Label>
            <select
              id="pro-use"
              name="intended_use"
              className={SELECT_CLASS}
              defaultValue=""
            >
              <option value="">—</option>
              {INTENDED_USES.map((u) => (
                <option key={u} value={u}>
                  {t.uses[u]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pro-pitch">{t.pitch}</Label>
            <textarea
              id="pro-pitch"
              name="pitch"
              rows={3}
              maxLength={PITCH_MAX}
              placeholder={t.pitchPlaceholder}
              onChange={(e) => setPitchLength(e.target.value.length)}
              className="w-full rounded-[8px] border border-border bg-background p-2 text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {interpolate(t.pitchCounter, {
                count: pitchLength,
                max: PITCH_MAX,
              })}
            </p>
          </div>

          {error && (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {t.cancel}
            </Button>
            <PendingButton label={t.submit} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
