"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { mockSignInAs } from "@/lib/auth/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { EMAIL_AUTH_ENABLED, OTP_AUTH_ENABLED } from "@/lib/env";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { PasswordForm } from "./password-form";
import { OtpForm } from "./otp-form";
import { AuthError } from "./auth-error";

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

/**
 * Login shell: Google OAuth, then whichever email methods are enabled in
 * `env.ts`. When both are on, a text switch toggles between them and password
 * is the default. In mock mode (no Supabase keys) the demo identities show
 * instead.
 */
export function LoginForm({ supabaseEnabled }: { supabaseEnabled: boolean }) {
  const { dict } = useI18n();
  const t = dict.auth;
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/";
  // Failures that happened on another route and redirected back here.
  const urlError = searchParams.get("error");
  const urlErrorText =
    urlError === "oauth"
      ? t.oauthError
      : urlError === "resetExpired"
        ? t.resetExpired
        : null;

  const [method, setMethod] = useState<"password" | "otp">("password");
  const [googlePending, startGoogle] = useTransition();
  const [mockPending, startMock] = useTransition();

  const bothMethods = EMAIL_AUTH_ENABLED && OTP_AUTH_ENABLED;
  const activeMethod = bothMethods
    ? method
    : OTP_AUTH_ENABLED
      ? "otp"
      : "password";
  const anyEmailMethod = EMAIL_AUTH_ENABLED || OTP_AUTH_ENABLED;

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

  return (
    <div className="space-y-6">
      {urlErrorText && <AuthError message={urlErrorText} />}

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

      {supabaseEnabled && anyEmailMethod && (
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-card px-2 text-muted-foreground">{t.or}</span>
          </div>
        </div>
      )}

      {anyEmailMethod && (
        <div className="space-y-4">
          {activeMethod === "otp" ? <OtpForm /> : <PasswordForm />}

          {bothMethods && (
            <p className="text-center text-sm">
              <button
                type="button"
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() =>
                  setMethod(activeMethod === "otp" ? "password" : "otp")
                }
              >
                {activeMethod === "otp" ? t.usePasswordInstead : t.useCodeInstead}
              </button>
            </p>
          )}
        </div>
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
