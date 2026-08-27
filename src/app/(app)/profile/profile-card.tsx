"use client";

import { useFormState } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { saveUsername, type UsernameState } from "@/lib/account/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { problemText } from "@/lib/account/problem-text";

export function ProfileCard({
  username,
  email,
}: {
  username: string | null;
  email: string;
}) {
  const t = useI18n().dict.profile;
  const [state, formAction] = useFormState<UsernameState, FormData>(saveUsername, {});
  const error = problemText(t.errors, state?.error);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.username}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!username && (
          <p className="text-sm text-muted-foreground">{t.setUsernamePrompt}</p>
        )}
        <form action={formAction} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="username">{t.username}</Label>
            <Input
              id="username"
              name="username"
              dir="ltr"
              defaultValue={username ?? ""}
              placeholder={t.usernamePlaceholder}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>{t.accountEmail}</Label>
            <Input value={email} dir="ltr" disabled readOnly />
            <p className="text-xs text-muted-foreground">{t.emailReadOnly}</p>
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
          <PendingButton label={t.save} />
        </form>
      </CardContent>
    </Card>
  );
}
