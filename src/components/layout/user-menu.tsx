"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useTheme } from "next-themes";
import {
  History,
  LogOut,
  Moon,
  Shield,
  Sparkles,
  Sun,
  User,
  Check,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/components/providers/i18n-provider";
import { setLocale } from "@/lib/locale-actions";
import { signOut } from "@/lib/auth/actions";
import type { Locale, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

function initials(label: string): string {
  const name = label.includes("@") ? label.split("@")[0] : label;
  return (name || label).slice(0, 2).toUpperCase();
}

export function UserMenu({
  email,
  username,
  role,
  credits,
  unlimited,
  isSuperadmin,
  locale,
}: {
  email: string;
  username: string | null;
  role: Role;
  credits: number;
  unlimited: boolean;
  isSuperadmin: boolean;
  locale: Locale;
}) {
  const { dict } = useI18n();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [pending, startTransition] = useTransition();

  const label = username ?? email;

  function chooseLocale(next: Locale) {
    if (next === locale) return;
    startTransition(async () => {
      await setLocale(next);
      router.refresh();
    });
  }

  const planLabel = unlimited
    ? dict.profile.unlimited
    : `${credits} ${dict.profile.credits.toLowerCase()}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label={dict.nav.menu}
      >
        {initials(label)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-1 py-2">
          <span className="truncate text-sm font-medium text-foreground">
            {label}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="h-3 w-3" />
            {planLabel}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuItem asChild>
          <Link href="/profile">
            <User />
            {dict.nav.profile}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/history">
            <History />
            {dict.nav.history}
          </Link>
        </DropdownMenuItem>
        {isSuperadmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <Shield />
              {dict.nav.admin}
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuLabel>{dict.nav.language}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => chooseLocale("en")} disabled={pending}>
          <Check
            className={cn("opacity-0", locale === "en" && "opacity-100")}
          />
          {dict.nav.english}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => chooseLocale("ar")} disabled={pending}>
          <Check
            className={cn("opacity-0", locale === "ar" && "opacity-100")}
          />
          {dict.nav.arabic}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
          {dict.nav.theme}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        {/* Not red. Red is the flag: the mark and a high-severity finding, and
            nothing else. Signing out is neither a warning nor a finding, and a
            red menu item here would spend the one colour the product uses to
            mean "this clause is dangerous" on a routine action. */}
        <DropdownMenuItem
          onSelect={() => startTransition(() => void signOut())}
        >
          <LogOut />
          {dict.common.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
