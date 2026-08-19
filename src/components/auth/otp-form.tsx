"use client";

import { useFormState } from "react-dom";
import { Mail } from "lucide-react";
import { emailOtpAction, type OtpState } from "@/lib/auth/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "./submit-button";
import { AuthError } from "./auth-error";

/**
 * Email OTP sign-in, which doubles as sign-up — a first-time address simply
 * gets an account. Two steps in one form: the step is derived from the server
 * action's state rather than a parallel client flag, so the two cannot drift.
 */
export function OtpForm() {
  const { dict } = useI18n();
  const t = dict.auth;
  const [state, formAction] = useFormState<OtpState, FormData>(
    emailOtpAction,
    {},
  );

  const errorText = state.error
    ? state.error === "invalidCode"
      ? t.invalidCode
      : state.error === "invalidEmail"
        ? t.invalidEmail
        : state.error
    : null;

  // Step 2 — a code is out; collect it.
  if (state.sent && state.email) {
    return (
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="email" value={state.email} />

        <div className="flex items-start gap-2.5 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
          <Mail className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{interpolate(t.codeSentTo, { email: state.email })}</span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="code">{t.codeLabel}</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder={t.codePlaceholder}
            dir="ltr"
            className="text-center text-lg tracking-[0.4em]"
            required
          />
        </div>

        {errorText && <AuthError message={errorText} />}

        <SubmitButton label={t.verifyCode} name="intent" value="verify" />

        <div className="flex items-center justify-center gap-3 text-sm">
          <SubmitButton
            label={t.resendCode}
            name="intent"
            value="send"
            variant="link"
            spinner={false}
          />
          <span className="text-muted-foreground">·</span>
          <SubmitButton
            label={t.useDifferentEmail}
            name="intent"
            value="restart"
            variant="link"
            spinner={false}
          />
        </div>
      </form>
    );
  }

  // Step 1 — ask for the address.
  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="otp-email">{t.emailLabel}</Label>
        <Input
          id="otp-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder={t.emailPlaceholder}
          dir="ltr"
          required
        />
      </div>

      {errorText && <AuthError message={errorText} />}

      <SubmitButton label={t.sendCode} name="intent" value="send" />
    </form>
  );
}
