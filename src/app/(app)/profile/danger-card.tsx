"use client";

import { useFormState } from "react-dom";
import { AlertCircle } from "lucide-react";
import { deleteAccount, type DeleteState } from "@/lib/account/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { problemText } from "@/lib/account/problem-text";

export function DangerCard({ email }: { email: string }) {
  const t = useI18n().dict.profile;
  const [state, formAction] = useFormState<DeleteState, FormData>(deleteAccount, {});
  const error = problemText(t.errors, state?.error);

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">{t.danger}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t.dangerBody}</p>
        <form action={formAction} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="confirm">{t.dangerConfirmLabel}</Label>
            <Input id="confirm" name="confirm" dir="ltr" placeholder={email} required />
          </div>
          {error && (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
          <PendingButton label={t.deleteAccount} variant="outline" />
        </form>
      </CardContent>
    </Card>
  );
}
