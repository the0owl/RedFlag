import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMockDb } from "@/lib/db/mock";

/**
 * The user-facing Pro actions against the mock database.
 *
 * `next/cache` and the session are stubbed; the database is real (in-memory), so
 * these cover the guard-plus-insert path the dialog depends on, including the
 * unique-violation translation that a double-click produces.
 */

const { current } = vi.hoisted(() => ({ current: { id: "seed-demo" } }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => {
    const user = await getMockDb().getUserById(current.id);
    if (!user) throw new Error("UNAUTHENTICATED");
    return user;
  },
}));
// getDb() picks its backend from the environment; vitest loads no .env, so it
// would already return the mock. Pinning it here makes that a property of the
// test rather than of the machine it runs on.
vi.mock("@/lib/db", async () => {
  const { getMockDb: mock } = await import("@/lib/db/mock");
  return { getDb: () => mock(), usingMockDb: () => true };
});

const db = getMockDb();
const { submitProRequest, acknowledgeProNotice } = await import("./actions");

const ANSWERS = {
  full_name: "Demo User",
  applicant_kind: "blogger",
  profile_url: "demo.blog",
  found_us_on: "reddit",
  audience_size: "1k_10k",
  country: "Egypt",
  intended_use: "content",
  pitch: "I write about app terms.",
};

function form(patch: Record<string, string> = {}): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...ANSWERS, ...patch })) fd.set(k, v);
  return fd;
}

const submit = (patch?: Record<string, string>) =>
  submitProRequest({}, form(patch));

beforeEach(async () => {
  current.id = "seed-demo";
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

describe("submitProRequest", () => {
  it("stores a validated, normalized application", async () => {
    expect(await submit()).toEqual({ sent: true });
    const rows = (await db.listProRequests()).filter(
      (r) => r.user_id === "seed-demo",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("pending");
    // Normalization is the validator's job; this asserts the action stores its
    // output rather than the raw form values.
    expect(rows[0].profile_url).toBe("https://demo.blog");
    expect(rows[0].pitch).toBe("I write about app terms.");
  });

  it("returns the validation code and stores nothing", async () => {
    expect(await submit({ full_name: "" })).toEqual({ error: "nameInvalid" });
    expect(
      (await db.listProRequests()).filter((r) => r.user_id === "seed-demo"),
    ).toHaveLength(0);
  });

  it("requires a URL from a blogger", async () => {
    expect(await submit({ profile_url: "" })).toEqual({ error: "urlRequired" });
  });

  it("reports alreadyPending on a second submission", async () => {
    await submit();
    expect(await submit()).toEqual({ error: "alreadyPending" });
    expect(
      (await db.listProRequests()).filter((r) => r.user_id === "seed-demo"),
    ).toHaveLength(1);
  });

  it("refuses a user who is already Pro", async () => {
    await db.updateUser("seed-demo", { is_pro: true });
    expect(await submit()).toEqual({ error: "notEligible" });
  });

  it("refuses a superadmin", async () => {
    current.id = "seed-superadmin";
    expect(await submit()).toEqual({ error: "notEligible" });
  });

  it("lets a refused user apply again", async () => {
    await submit();
    const [row] = (await db.listProRequests()).filter(
      (r) => r.user_id === "seed-demo",
    );
    await db.decideProRequest(row.id, {
      status: "refused",
      decided_by: "seed-superadmin",
    });
    expect(await submit()).toEqual({ sent: true });
  });
});

describe("acknowledgeProNotice", () => {
  it("clears the flag and leaves Pro alone", async () => {
    await db.updateUser("seed-demo", {
      is_pro: true,
      pro_notice_pending: true,
      pro_grant_ends_at: "2026-10-01T00:00:00.000Z",
    });
    await acknowledgeProNotice();
    const user = await db.getUserById("seed-demo");
    expect(user?.pro_notice_pending).toBe(false);
    expect(user?.is_pro).toBe(true);
    expect(user?.pro_grant_ends_at).toBe("2026-10-01T00:00:00.000Z");
  });

  it("is a no-op when no notice is pending", async () => {
    await acknowledgeProNotice();
    expect((await db.getUserById("seed-demo"))?.pro_notice_pending).toBe(false);
  });
});
