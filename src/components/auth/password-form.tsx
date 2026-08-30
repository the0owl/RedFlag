"use client";

import { useFormState } from "react-dom";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import {
  requestPasswordReset,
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

type Mode = "signin" | "signup" | "reset";

/** Email/username + password, with inline toggles to sign-up and to reset. */
export function PasswordForm() {
  const [mode, setMode] = useState<Mode>("signin");
  // Keyed by mode: switching remounts the inner form, so useFormState resets
  // and an error raised in one mode can't render over the other's fields. It
  // also means "back to sign in" needs no server round-trip to clear state.
  return <PasswordFormInner key={mode} mode={mode} onMode={setMode} />;
}

const ACTIONS = {
  signin: signInWithPassword,
  signup: signUpWithPassword,
  reset: requestPasswordReset,
};

function PasswordFormInner({
  mode,
  onMode,
}: {
  mode: Mode;
  onMode: (mode: Mode) => void;
}) {
  const { dict } = useI18n();
  const t = dict.auth;
  const [state, formAction] = useFormState<AuthState, FormData>(ACTIONS[mode], {});
  const errorText = authErrorText(t, state.error);

  /** Plain text button, styled like the sign-up/sign-in switch. */
  const link = (label: string, to: Mode) => (
    <button
      type="button"
      className="font-medium text-foreground underline-offset-4 hover:underline"
      onClick={() => onMode(to)}
    >
      {label}
    </button>
  );

  if (state.resetSent && state.email) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{interpolate(t.resetLinkSent, { email: state.email })}</span>
        </div>
        <p className="text-center text-sm">{link(t.backToSignIn, "signin")}</p>
      </div>
    );
  }

  if (mode === "reset") {
    return (
      <form action={formAction} className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-medium">{t.resetTitle}</h2>
          <p className="text-xs text-muted-foreground">{t.resetDescription}</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="reset-email">{t.emailLabel}</Label>
          <Input
            id="reset-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={t.emailPlaceholder}
            dir="ltr"
            required
          />
        </div>

        {errorText && <AuthError message={errorText} />}

        <SubmitButton label={t.sendResetLink} />

        <p className="text-center text-sm">{link(t.backToSignIn, "signin")}</p>
      </form>
    );
  }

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
          {mode === "signin" && (
            <p className="text-end text-xs">
              <button
                type="button"
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() => onMode("reset")}
              >
                {t.forgotPassword}
              </button>
            </p>
          )}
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
        {link(mode === "signin" ? t.createAccount : t.signIn, mode === "signin" ? "signup" : "signin")}
      </p>
    </>
  );
}
