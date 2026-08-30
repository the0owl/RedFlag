"use client";

import { useFormState } from "react-dom";
import { resetPassword, type AuthState } from "@/lib/auth/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "./submit-button";
import { AuthError, authErrorText } from "./auth-error";

/**
 * Set a new password on the session a recovery link created. There is no
 * current-password field: the mailed link is what proved ownership.
 */
export function ResetPasswordForm() {
  const { dict } = useI18n();
  const t = dict.auth;
  const [state, formAction] = useFormState<AuthState, FormData>(resetPassword, {});
  const errorText = authErrorText(t, state.error);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="password">{t.newPasswordLabel}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          dir="ltr"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm">{t.confirmNewPasswordLabel}</Label>
        <Input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          dir="ltr"
          required
        />
      </div>

      {errorText && <AuthError message={errorText} />}

      <SubmitButton label={t.saveNewPassword} />
    </form>
  );
}
