import { FREE_CREDITS_DEFAULT, SUPERADMIN_CREDITS } from "@/lib/env";
import type { Role } from "@/lib/types";

/** The superadmin email (env override, defaults to the project owner). */
export function superadminEmail(): string {
  return (process.env.SUPERADMIN_EMAIL || "yussefa20002@gmail.com").toLowerCase();
}

export function roleForEmail(email: string): Role {
  return email.trim().toLowerCase() === superadminEmail() ? "superadmin" : "user";
}

/** Default column values for a newly-seen account, derived from its email. */
export function defaultsForEmail(email: string): {
  role: Role;
  is_pro: boolean;
  scan_credits: number;
} {
  const role = roleForEmail(email);
  const isAdmin = role === "superadmin";
  return {
    role,
    is_pro: isAdmin,
    scan_credits: isAdmin ? SUPERADMIN_CREDITS : FREE_CREDITS_DEFAULT,
  };
}

/** Whether this user gets unlimited scans (no credit deduction). */
export function isUnlimited(user: {
  role: Role;
  is_pro: boolean;
}): boolean {
  return user.role === "superadmin" || user.is_pro;
}
