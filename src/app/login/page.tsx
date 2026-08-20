import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { getServerI18n } from "@/lib/locale";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent } from "@/components/ui/card";
import { LoginForm } from "@/components/auth/login-form";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default async function LoginPage() {
  // Already signed in? Skip the form.
  const session = await getSession();
  if (session) redirect("/");

  const { dict } = await getServerI18n();
  const supabaseEnabled = isSupabaseConfigured();

  return (
    <main className="bg-grid relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo />
          <h1 className="mt-6 text-xl font-semibold tracking-tight">
            {dict.auth.title}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {dict.auth.subtitle}
          </p>
        </div>

        <Card className="shadow-soft">
          <CardContent className="pt-6">
            <Suspense fallback={null}>
              <LoginForm supabaseEnabled={supabaseEnabled} />
            </Suspense>
          </CardContent>
        </Card>

        <div className="mt-6 flex flex-col items-center gap-4">
          <ThemeToggle />
          <p className="text-center text-xs text-muted-foreground">
            {dict.common.poweredBy}
          </p>
        </div>
      </div>
    </main>
  );
}
