import type { AppUser } from "@/lib/types";
import { isUnlimited } from "@/lib/auth/roles";

export interface MeResponse {
  email: string;
  isPro: boolean;
  unlimited: boolean;
  creditsLeft: number | null; // null when unlimited
}

export function meResponseFor(user: AppUser): MeResponse {
  const unlimited = isUnlimited(user);
  return {
    email: user.email,
    isPro: user.is_pro,
    unlimited,
    creditsLeft: unlimited ? null : user.scan_credits,
  };
}
