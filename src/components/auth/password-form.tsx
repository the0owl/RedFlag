"use client";

import { useFormState } from "react-dom";
import { useState } from "react";
import {
  signInWithPassword,
  signUpWithPassword,
  type AuthState,
} from "@/lib/auth/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "./submit-button";
import { AuthError } from "./auth-error";

/** Email + password sign-in, with an inline toggle to sign-up. */
export function PasswordForm() {
  const { dict } = useI18n();
  const t = dict.auth;

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const action = mode === "signin" ? signInWithPassword : signUpWithPassword;
  const [state, formAction] = useFormState<AuthState, FormData>(action, {});

  // Known codes map to localized copy; anything else (a raw Supabase message
  // in live mode) is shown verbatim.
  const errorText = state.error
    ? state.error === "invalidCredentials"
      ? t.invalidCredentials
      : state.error
    : null;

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
