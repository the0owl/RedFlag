import { describe, it, expect } from "vitest";
import { canRequestPro } from "./guards";
import type { AppUser, ProRequest } from "@/lib/types";

function user(patch: Partial<AppUser> = {}): AppUser {
  return {
    id: "u1",
    email: "sara@example.com",
    username: "sara",
    role: "user",
    is_pro: false,
    scan_credits: 3,
    created_at: "2026-08-01T00:00:00.000Z",
    deleted_at: null,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    subscription_status: null,
    current_period_end: null,
    cancel_at_period_end: false,
    pro_granted_at: null,
    pro_grant_ends_at: null,
    pro_notice_pending: false,
    ...patch,
  };
}

function request(status: ProRequest["status"]): ProRequest {
  return {
    id: "r1",
    user_id: "u1",
    status,
    full_name: "Sara Ahmed",
    applicant_kind: "developer",
    profile_url: null,
    found_us_on: "reddit",
    audience_size: null,
    country: null,
    intended_use: null,
    pitch: null,
    created_at: "2026-08-10T00:00:00.000Z",
    decided_at: null,
    decided_by: null,
    grant_starts_at: null,
    grant_ends_at: null,
  };
}

describe("canRequestPro", () => {
  it("allows a free user who has never applied", () => {
    expect(canRequestPro(user(), null)).toBeNull();
  });

  it("blocks a user with a pending application", () => {
    expect(canRequestPro(user(), request("pending"))).toBe("alreadyPending");
  });

  it("allows a refused user to apply again", () => {
    expect(canRequestPro(user(), request("refused"))).toBeNull();
  });

  it("blocks a user who is already Pro", () => {
    expect(canRequestPro(user({ is_pro: true }), request("accepted"))).toBe(
      "notEligible",
    );
  });

  it("blocks a superadmin", () => {
    expect(canRequestPro(user({ role: "superadmin" }), null)).toBe(
      "notEligible",
    );
  });

  it("reports Pro before pending when a row is somehow both", () => {
    // Defensive: if Pro was granted by the toggle while an application sat
    // pending, the user is not eligible — that is the more useful message.
    expect(canRequestPro(user({ is_pro: true }), request("pending"))).toBe(
      "notEligible",
    );
  });
});
