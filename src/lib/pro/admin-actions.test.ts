import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMockDb } from "@/lib/db/mock";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  requireSuperadmin: async () => getMockDb().getUserById("seed-superadmin"),
}));
vi.mock("@/lib/db", async () => {
  const { getMockDb: mock } = await import("@/lib/db/mock");
  return { getDb: () => mock(), usingMockDb: () => true };
});

const db = getMockDb();
const { acceptProRequest, refuseProRequest } = await import("./admin-actions");

async function pendingRequest() {
  return db.createProRequest({
    user_id: "seed-demo",
    full_name: "Demo User",
    applicant_kind: "developer",
    profile_url: null,
    found_us_on: "reddit",
    audience_size: null,
    country: null,
    intended_use: null,
    pitch: null,
  });
}

beforeEach(async () => {
  for (const r of await db.listProRequests()) {
    if (r.user_id === "seed-demo") await db.deleteProRequest(r.id);
  }
  await db.updateUser("seed-demo", {
    is_pro: false,
    pro_granted_at: null,
    pro_grant_ends_at: null,
    pro_notice_pending: false,
  });
});

describe("acceptProRequest", () => {
  it("grants Pro for one month and arms the notice", async () => {
    const request = await pendingRequest();
    await acceptProRequest(request.id);

    const user = await db.getUserById("seed-demo");
    expect(user?.is_pro).toBe(true);
    expect(user?.pro_notice_pending).toBe(true);
    expect(user?.pro_granted_at).toBeTruthy();
    expect(user?.pro_grant_ends_at).toBeTruthy();

    const start = new Date(user!.pro_granted_at!);
    const end = new Date(user!.pro_grant_ends_at!);
    // Roughly a month, checked loosely: addOneMonth's exact arithmetic is
    // pinned by grant.test.ts, and duplicating it here would test the clock.
    const days = (end.getTime() - start.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);
  });

  it("writes the same window onto the request row", async () => {
    const request = await pendingRequest();
    await acceptProRequest(request.id);
    const [row] = (await db.listProRequests("accepted")).filter(
      (r) => r.id === request.id,
    );
    const user = await db.getUserById("seed-demo");
    expect(row.decided_by).toBe("seed-superadmin");
    expect(row.grant_starts_at).toBe(user?.pro_granted_at);
    expect(row.grant_ends_at).toBe(user?.pro_grant_ends_at);
  });

  it("never touches the Stripe columns", async () => {
    const request = await pendingRequest();
    await acceptProRequest(request.id);
    const user = await db.getUserById("seed-demo");
    // A manual grant must not look like a subscription, or the billing portal
    // and listInvoices would report on one that does not exist.
    expect(user?.subscription_status).toBeNull();
    expect(user?.current_period_end).toBeNull();
    expect(user?.stripe_subscription_id).toBeNull();
  });

  it("does nothing for an unknown id", async () => {
    await acceptProRequest("nope");
    expect((await db.getUserById("seed-demo"))?.is_pro).toBe(false);
  });

  it("cannot grant twice from a stale page", async () => {
    const request = await pendingRequest();
    await acceptProRequest(request.id);
    const first = (await db.getUserById("seed-demo"))!.pro_grant_ends_at;
    await acceptProRequest(request.id);
    expect((await db.getUserById("seed-demo"))?.pro_grant_ends_at).toBe(first);
  });
});

describe("refuseProRequest", () => {
  it("records the refusal and leaves the user untouched", async () => {
    const request = await pendingRequest();
    await refuseProRequest(request.id);

    const [row] = (await db.listProRequests("refused")).filter(
      (r) => r.id === request.id,
    );
    expect(row.decided_by).toBe("seed-superadmin");
    expect(row.grant_ends_at).toBeNull();

    const user = await db.getUserById("seed-demo");
    expect(user?.is_pro).toBe(false);
    expect(user?.pro_notice_pending).toBe(false);
    expect(user?.pro_granted_at).toBeNull();
  });

  it("does nothing for an already-decided request", async () => {
    const request = await pendingRequest();
    await refuseProRequest(request.id);
    await acceptProRequest(request.id);
    expect((await db.getUserById("seed-demo"))?.is_pro).toBe(false);
  });
});
