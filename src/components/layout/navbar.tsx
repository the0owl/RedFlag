import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { UserMenu } from "./user-menu";
import { isUnlimited } from "@/lib/auth/roles";
import { getLocale } from "@/lib/locale";
import type { AppUser } from "@/lib/types";

export function Navbar({ user }: { user: AppUser }) {
  const locale = getLocale();
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <Link href="/" aria-label="ItsFlag AI" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
        </Link>
        <UserMenu
          email={user.email}
          username={user.username}
          role={user.role}
          credits={user.scan_credits}
          unlimited={isUnlimited(user)}
          isSuperadmin={user.role === "superadmin"}
          locale={locale}
        />
      </div>
    </header>
  );
}
