"use client";

import { useFormState } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { changePassword, type PasswordState } from "@/lib/account/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { problemText } from "@/lib/account/problem-text";

export function PasswordCard({
  isMock,
  canChangePassword,
}: {
  isMock: boolean;
  canChangePassword: boolean;
}) {
  const t = useI18n().dict.profile;
  const [state, formAction] = useFormState<PasswordState, FormData>(changePassword, {});
  const error = problemText(t.errors, state?.error);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.password}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isMock ? (
          <p className="text-sm text-muted-foreground">{t.passwordDemoNotice}</p>
        ) : !canChangePassword ? (
          <p className="text-sm text-muted-foreground">{t.passwordGoogleNotice}</p>
        ) : (
          <form action={formAction} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="current">{t.currentPassword}</Label>
              <Input id="current" name="current" type="password" autoComplete="current-password" dir="ltr" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="next">{t.newPassword}</Label>
              <Input id="next" name="next" type="password" autoComplete="new-password" dir="ltr" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">{t.confirmNewPassword}</Label>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" dir="ltr" required />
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
                {t.passwordChanged}
              </p>
            )}
            <PendingButton label={t.changePassword} />
          </form>
        )}
      </CardContent>
    </Card>
  );
}
