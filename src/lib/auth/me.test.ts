import { describe, it, expect } from "vitest";
import { meResponseFor } from "./me";
import type { AppUser } from "@/lib/types";

const base: AppUser = {
  id: "u1", email: "A@B.com", role: "user", scan_credits: 3, is_pro: false,
  username: null, subscription_status: null, cancel_at_period_end: false,
  current_period_end: null, stripe_customer_id: null, stripe_subscription_id: null,
  created_at: "", deleted_at: null,
  pro_granted_at: null, pro_grant_ends_at: null, pro_notice_pending: false,
};

describe("meResponseFor", () => {
  it("reports a free user with remaining credits", () => {
    expect(meResponseFor(base)).toEqual({ email: "A@B.com", isPro: false, unlimited: false, creditsLeft: 3 });
  });
  it("reports pro/unlimited with null credits", () => {
    expect(meResponseFor({ ...base, is_pro: true })).toEqual({ email: "A@B.com", isPro: true, unlimited: true, creditsLeft: null });
  });
  it("treats superadmin as unlimited", () => {
    expect(meResponseFor({ ...base, role: "superadmin" }).unlimited).toBe(true);
  });
});
