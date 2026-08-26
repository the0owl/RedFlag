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

type Mode = "signin" | "signup";

/** Email/username + password, with an inline toggle to sign-up. */
export function PasswordForm() {
  const [mode, setMode] = useState<Mode>("signin");
  // Keyed by mode: switching remounts the inner form, so useFormState resets
  // and an error raised in one mode can't render over the other's fields.
  return (
    <PasswordFormInner
      key={mode}
      mode={mode}
      onToggle={() => setMode(mode === "signin" ? "signup" : "signin")}
    />
  );
}

function PasswordFormInner({ mode, onToggle }: { mode: Mode; onToggle: () => void }) {
  const { dict } = useI18n();
  const t = dict.auth;
  const action = mode === "signin" ? signInWithPassword : signUpWithPassword;
  const [state, formAction] = useFormState<AuthState, FormData>(action, {});
  const errorText = authErrorText(t, state.error);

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
        {mode === "signup" && (
          <div className="space-y-2">
            <Label htmlFor="username">{t.usernameLabel}</Label>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              placeholder={t.usernamePlaceholder}
              dir="ltr"
              required
            />
            <p className="text-xs text-muted-foreground">{t.usernameHint}</p>
          </div>
        )}

        {mode === "signin" ? (
          <div className="space-y-2">
            <Label htmlFor="identifier">{t.identifierLabel}</Label>
            <Input
              id="identifier"
              name="identifier"
              autoComplete="username"
              placeholder={t.identifierPlaceholder}
              dir="ltr"
              required
            />
          </div>
        ) : (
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
        )}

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

        {mode === "signup" && (
          <div className="space-y-2">
            <Label htmlFor="confirm">{t.confirmPasswordLabel}</Label>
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
        )}

        {errorText && <AuthError message={errorText} />}

        <SubmitButton label={mode === "signin" ? t.signIn : t.createAccount} />
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {mode === "signin" ? t.noAccount : t.haveAccount}{" "}
        <button
          type="button"
          className="font-medium text-foreground underline-offset-4 hover:underline"
          onClick={onToggle}
        >
          {mode === "signin" ? t.createAccount : t.signIn}
        </button>
      </p>
    </>
  );
}
