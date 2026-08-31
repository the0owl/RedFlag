import { describe, it, expect } from "vitest";
import { overdueGrants } from "./overdue";
import type { AppUser } from "@/lib/types";

const NOW = new Date("2026-09-15T12:00:00Z");

function user(patch: Partial<AppUser>): AppUser {
  return {
    id: "u1",
    email: "sara@example.com",
    username: null,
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

describe("overdueGrants", () => {
  it("lists a Pro user whose window has passed", () => {
    const ended = user({
      id: "ended",
      is_pro: true,
      pro_granted_at: "2026-08-10T00:00:00.000Z",
      pro_grant_ends_at: "2026-09-10T00:00:00.000Z",
    });
    expect(overdueGrants([ended], NOW).map((u) => u.id)).toEqual(["ended"]);
  });

  it("ignores a window that has not ended yet", () => {
    const live = user({
      is_pro: true,
      pro_grant_ends_at: "2026-10-01T00:00:00.000Z",
    });
    expect(overdueGrants([live], NOW)).toEqual([]);
  });

  it("ignores indefinite Pro granted with the toggle", () => {
    // No window at all: the toggle grants Pro with no end, exactly as before.
    expect(overdueGrants([user({ is_pro: true })], NOW)).toEqual([]);
  });

  it("ignores a past window once Pro has been revoked", () => {
    // This is what removes a user from the banner after the superadmin acts.
    const revoked = user({
      is_pro: false,
      pro_grant_ends_at: "2026-09-10T00:00:00.000Z",
    });
    expect(overdueGrants([revoked], NOW)).toEqual([]);
  });

  it("ignores a superadmin", () => {
    const admin = user({
      role: "superadmin",
      is_pro: true,
      pro_grant_ends_at: "2026-09-10T00:00:00.000Z",
    });
    expect(overdueGrants([admin], NOW)).toEqual([]);
  });

  it("ignores a closed account", () => {
    const closed = user({
      is_pro: true,
      deleted_at: "2026-09-12T00:00:00.000Z",
      pro_grant_ends_at: "2026-09-10T00:00:00.000Z",
    });
    expect(overdueGrants([closed], NOW)).toEqual([]);
  });

  it("puts the longest overdue first", () => {
    const rows = [
      user({
        id: "recent",
        is_pro: true,
        pro_grant_ends_at: "2026-09-14T00:00:00.000Z",
      }),
      user({
        id: "oldest",
        is_pro: true,
        pro_grant_ends_at: "2026-08-20T00:00:00.000Z",
      }),
      user({
        id: "middle",
        is_pro: true,
        pro_grant_ends_at: "2026-09-01T00:00:00.000Z",
      }),
    ];
    expect(overdueGrants(rows, NOW).map((u) => u.id)).toEqual([
      "oldest",
      "middle",
      "recent",
    ]);
  });

  it("ignores an unparseable date rather than throwing", () => {
    expect(
      overdueGrants([user({ is_pro: true, pro_grant_ends_at: "soon" })], NOW),
    ).toEqual([]);
  });
});
