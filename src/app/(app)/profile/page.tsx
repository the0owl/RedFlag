import { redirect } from "next/navigation";
import { getSession, getAuthProviders } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { usingMockDb, getDb } from "@/lib/db";
import { listInvoices } from "@/lib/billing/invoices";
import { OneShotToast } from "@/components/feedback/one-shot-toast";
import { BackButton } from "@/components/layout/back-button";
import { ProfileCard } from "./profile-card";
import { PasswordCard } from "./password-card";
import { PlanCard } from "./plan-card";
import { InvoicesCard } from "./invoices-card";
import { DangerCard } from "./danger-card";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: { upgraded?: string; soon?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict, locale } = getServerI18n();
  const isMock = usingMockDb();
  const providers = await getAuthProviders();
  const canChangePassword = providers.includes("email");
  const invoices = await listInvoices(user);
  const isSuperadmin = user.role === "superadmin";
  // Superadmins can never apply, so their query is skipped rather than ignored.
  const latestRequest = isSuperadmin
    ? null
    : await getDb().getLatestProRequest(user.id);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-12">
      {user.is_pro && searchParams.upgraded === "1" && (
        <OneShotToast message={dict.profile.proActive} />
      )}

      {/* Reached only if a checkout POST slips past the disabled button. */}
      {searchParams.soon === "1" && (
        <OneShotToast message={dict.profile.proComingSoon} type="info" />
      )}

      <BackButton href="/" />

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{dict.profile.title}</h1>
        <p className="text-sm text-muted-foreground">{user.email}</p>
      </div>

      <ProfileCard username={user.username} email={user.email} />
      <PlanCard
        user={user}
        latestRequest={latestRequest}
        dict={dict.profile}
        locale={locale}
      />
      {!isSuperadmin && <InvoicesCard invoices={invoices} dict={dict.profile} locale={locale} />}
      <PasswordCard isMock={isMock} canChangePassword={canChangePassword} />
      {!isSuperadmin && <DangerCard email={user.email} />}
    </div>
  );
}
