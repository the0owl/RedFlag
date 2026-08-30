import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { Logo } from "@/components/brand/logo";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/**
 * Where a password-recovery link lands, after /auth/callback has exchanged its
 * code for a session. No session means the link expired or was already spent,
 * so send them back to ask for a fresh one rather than showing a form that
 * cannot save.
 */
export default async function ResetPasswordPage() {
  const session = await getSession();
  if (!session) redirect("/login?error=resetExpired");

  const { dict } = await getServerI18n();

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <section className="w-full max-w-sm">
          <div className="flex justify-center">
            <Logo />
          </div>
          <h1 className="mt-6 text-center text-2xl font-semibold tracking-[-0.02em]">
            {dict.auth.newPasswordTitle}
          </h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            {dict.auth.newPasswordDescription}
          </p>

          <div className="mt-6 rounded-lg border border-border bg-card p-6">
            <ResetPasswordForm />
          </div>

          <div className="mt-6 flex justify-center">
            <ThemeToggle />
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
