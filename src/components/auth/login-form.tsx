"use client";

import { useFormState, useFormStatus } from "react-dom";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import {
  signInWithPassword,
  signUpWithPassword,
  mockSignInAs,
  type AuthState,
} from "@/lib/auth/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { EMAIL_AUTH_ENABLED } from "@/lib/env";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending && <Loader2 className="h-4 w-4 animate-spin" />}
      {label}
    </Button>
  );
}

/** The "G" mark for the Google OAuth button. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06L5.84 9.9C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

export function LoginForm({ supabaseEnabled }: { supabaseEnabled: boolean }) {
  const { dict } = useI18n();
  const t = dict.auth;
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/";
  const oauthError = searchParams.get("error") === "oauth";

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const action = mode === "signin" ? signInWithPassword : signUpWithPassword;
  const [state, formAction] = useFormState<AuthState, FormData>(action, {});

  const [googlePending, startGoogle] = useTransition();
  const [mockPending, startMock] = useTransition();

  function signInWithGoogle() {
    startGoogle(async () => {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            redirectTo,
          )}`,
        },
      });
    });
  }

  // Known error codes map to localized copy; anything else (e.g. a raw
  // Supabase message in live mode) is shown verbatim.
  const errorText = state.error
    ? state.error === "invalidCredentials"
      ? t.invalidCredentials
      : state.error
    : null;

  return (
    <div className="space-y-6">
      {supabaseEnabled && (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={signInWithGoogle}
          disabled={googlePending}
        >
          {googlePending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <GoogleMark />
          )}
          {t.continueWithGoogle}
        </Button>
      )}

      {supabaseEnabled && EMAIL_AUTH_ENABLED && (
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-card px-2 text-muted-foreground">{t.or}</span>
          </div>
        </div>
      )}

      {EMAIL_AUTH_ENABLED && (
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
                required
              />
            </div>

            {(errorText || oauthError) && (
              <p
                className="rounded-lg bg-[hsl(var(--risk-high)/0.1)] px-3 py-2 text-sm text-[hsl(var(--risk-high))]"
                role="alert"
              >
                {errorText || t.oauthError}
              </p>
            )}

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
      )}

      {!supabaseEnabled && (
        <div className="rounded-xl border border-dashed border-border bg-muted/40 p-4">
          <p className="mb-3 text-xs font-medium text-muted-foreground">
            {t.devNote}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={mockPending}
              onClick={() => startMock(() => void mockSignInAs("user"))}
            >
              {t.signInAsUser}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={mockPending}
              onClick={() => startMock(() => void mockSignInAs("admin"))}
            >
              {t.signInAsAdmin}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
