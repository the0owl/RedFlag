"use client";

import { useFormState } from "react-dom";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import {
  signInWithPassword,
  signUpWithPassword,
  type AuthState,
} from "@/lib/auth/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "./submit-button";
import { AuthError, authErrorText } from "./auth-error";

/** Email + password sign-in, with an inline toggle to sign-up. */
export function PasswordForm() {
  const { dict } = useI18n();
  const t = dict.auth;

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const action = mode === "signin" ? signInWithPassword : signUpWithPassword;
  const [state, formAction] = useFormState<AuthState, FormData>(action, {});

  const errorText = authErrorText(t, state.error);

  // Sign-up succeeded but the account is parked until the address is confirmed,
  // so there is no session to navigate with. Say that plainly — this is the
  // state that used to bounce the user back to a blank login page.
  if (state.pendingConfirmation && state.email) {
    return (
      <form action={formAction} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{interpolate(t.confirmEmailSent, { email: state.email })}</span>
        </div>

        <div className="flex justify-center">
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

  return (
    <>
      <form action={formAction} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">{t.emailLabel}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={t.emailPlaceholder}
            dir="ltr"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">{t.passwordLabel}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            placeholder="••••••••"
            dir="ltr"
            required
          />
        </div>

        {errorText && <AuthError message={errorText} />}

        <SubmitButton label={mode === "signin" ? t.signIn : t.createAccount} />
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {mode === "signin" ? t.noAccount : t.haveAccount}{" "}
        <button
          type="button"
          className="font-medium text-foreground underline-offset-4 hover:underline"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? t.createAccount : t.signIn}
        </button>
      </p>
    </>
  );
}
