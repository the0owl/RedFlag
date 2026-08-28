import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { getServerI18n } from "@/lib/locale";
import { Logo } from "@/components/brand/logo";
import { LoginForm } from "@/components/auth/login-form";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default async function LoginPage() {
  // Already signed in? Skip the form.
  const session = await getSession();
  if (session) redirect("/");

  const { dict } = await getServerI18n();
  const supabaseEnabled = isSupabaseConfigured();

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <main className="flex flex-1 items-stretch">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-4 py-12 lg:grid-cols-2 lg:gap-16 lg:px-8">
          {/* Left: the argument. The grid backdrop is scoped to this column so
              the form sits on plain paper. */}
          <section className="bg-grid order-1 flex flex-col justify-center text-center lg:min-h-[28rem] lg:py-16 lg:text-start">
            <Logo className="self-center lg:self-start" />
            <h1 className="mt-6 text-3xl font-semibold tracking-[-0.02em] lg:text-4xl">
              {dict.auth.title}
            </h1>
            <p className="mt-3 text-base text-muted-foreground">
              {dict.auth.subtitle}
            </p>
            <div className="mt-8 hidden border-t border-border pt-6 lg:block">
              <p className="max-w-md text-sm leading-6 text-muted-foreground">
                {dict.legal.disclaimer}
              </p>
            </div>
          </section>

          {/* Right: the form. One hairline, no elevation. */}
          <section className="order-2 mx-auto w-full max-w-sm lg:mx-0 lg:max-w-md lg:justify-self-end">
            <div className="rounded-lg border border-border bg-card p-6">
              <Suspense fallback={null}>
                <LoginForm supabaseEnabled={supabaseEnabled} />
              </Suspense>

              {/* Creating an account is an acceptance, so the documents have to
                  be one click away from the form. The footer carries the links. */}
              <p className="mt-6 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">
                {dict.legal.consent}
              </p>
            </div>

            <div className="mt-6 flex justify-center lg:justify-start">
              <ThemeToggle />
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
