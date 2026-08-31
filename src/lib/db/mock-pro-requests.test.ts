import { describe, it, expect, beforeEach } from "vitest";
import { getMockDb } from "./mock";
import type { ProRequestInput } from "./index";

const db = getMockDb();

function input(patch: Partial<ProRequestInput> = {}): ProRequestInput {
  return {
    user_id: "seed-demo",
    full_name: "Demo User",
    applicant_kind: "developer",
    profile_url: null,
    found_us_on: "reddit",
    audience_size: null,
    country: null,
    intended_use: null,
    pitch: null,
    ...patch,
  };
}

/** The mock store is a module-level singleton; clear this user's rows per test. */
beforeEach(async () => {
  const mine = await db.listProRequests();
  for (const r of mine) {
    if (r.user_id === "seed-demo") await db.deleteProRequest(r.id);
  }
});

describe("mock pro requests", () => {
  it("seeds one pending request so the admin queue is not empty", async () => {
    const pending = await db.listProRequests("pending");
    expect(pending.some((r) => r.user_id === "seed-jane")).toBe(true);
  });

  it("creates a pending request and reads it back as the latest", async () => {
    const created = await db.createProRequest(input());
    expect(created.status).toBe("pending");
    expect(created.id).toBeTruthy();
    expect(created.decided_at).toBeNull();
    const latest = await db.getLatestProRequest("seed-demo");
    expect(latest?.id).toBe(created.id);
    expect(await db.getProRequestById(created.id)).toEqual(created);
  });

  it("refuses a second pending request with a unique violation", async () => {
    await db.createProRequest(input());
    await expect(db.createProRequest(input())).rejects.toMatchObject({
      code: "23505",
    });
  });

  it("allows a new request once the previous one is decided", async () => {
    const first = await db.createProRequest(input());
    await db.decideProRequest(first.id, {
      status: "refused",
      decided_by: "seed-superadmin",
    });
    const second = await db.createProRequest(input());
    expect(second.id).not.toBe(first.id);
    const latest = await db.getLatestProRequest("seed-demo");
    expect(latest?.id).toBe(second.id);
  });

  it("records a verdict with its grant window", async () => {
    const created = await db.createProRequest(input());
    const decided = await db.decideProRequest(created.id, {
      status: "accepted",
      decided_by: "seed-superadmin",
      grant_starts_at: "2026-09-01T00:00:00.000Z",
      grant_ends_at: "2026-10-01T00:00:00.000Z",
    });
    expect(decided?.status).toBe("accepted");
    expect(decided?.decided_by).toBe("seed-superadmin");
    expect(decided?.decided_at).toBeTruthy();
    expect(decided?.grant_ends_at).toBe("2026-10-01T00:00:00.000Z");
  });

  it("returns null when deciding an id that does not exist", async () => {
    expect(
      await db.decideProRequest("nope", {
        status: "refused",
        decided_by: "seed-superadmin",
      }),
    ).toBeNull();
  });

  it("filters by status and counts only pending rows", async () => {
    const before = await db.countPendingProRequests();
    const created = await db.createProRequest(input());
    expect(await db.countPendingProRequests()).toBe(before + 1);
    await db.decideProRequest(created.id, {
      status: "accepted",
      decided_by: "seed-superadmin",
    });
    expect(await db.countPendingProRequests()).toBe(before);
    const accepted = await db.listProRequests("accepted");
    expect(accepted.map((r) => r.id)).toContain(created.id);
    expect((await db.listProRequests("pending")).map((r) => r.id)).not.toContain(
      created.id,
    );
  });

  it("returns null for a user who has never applied", async () => {
    expect(await db.getLatestProRequest("seed-superadmin")).toBeNull();
  });

  it("refuses to decide a request twice", async () => {
    const created = await db.createProRequest(input());
    await db.decideProRequest(created.id, {
      status: "accepted",
      decided_by: "seed-superadmin",
    });
    // The second verdict finds no pending row. This is what stops a stale admin
    // page from granting a second month.
    expect(
      await db.decideProRequest(created.id, {
        status: "refused",
        decided_by: "seed-superadmin",
      }),
    ).toBeNull();
  });
});
