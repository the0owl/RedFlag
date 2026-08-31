import type { ReactNode } from "react";
import { getSession } from "@/lib/auth/session";
import { Navbar } from "@/components/layout/navbar";
import { PublicNav } from "@/components/layout/public-nav";
import { SiteFooter } from "@/components/layout/site-footer";
import { ProNoticeToast } from "@/components/feedback/pro-notice-toast";

/**
 * Shell for the app group. It no longer redirects unauthenticated visitors,
 * because `/` now has a public landing page. Every other page in this group
 * (`/history`, `/profile`, `/admin`) still guards itself with `getSession()`,
 * and `middleware.ts` bounces them before they render, so dropping the redirect
 * here does not open anything up.
 */
export default async function AppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getSession();

  return (
    <div className="flex min-h-[100dvh] flex-col">
      {user?.pro_notice_pending && (
        <ProNoticeToast until={user.pro_grant_ends_at} />
      )}
      {user ? <Navbar user={user} /> : <PublicNav />}
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
