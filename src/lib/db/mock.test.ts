import { beforeEach, describe, expect, it } from "vitest";
import { getMockDb } from "@/lib/db/mock";

// The mock persists its store on globalThis to survive HMR. Reset it before
// each test so every case starts from the known seed (demo/admin/jane).
beforeEach(() => {
  (globalThis as unknown as { __itsflagStore?: unknown }).__itsflagStore = undefined;
});

describe("getUserByUsername", () => {
  it("finds a seeded user case-insensitively", async () => {
    const db = getMockDb();
    expect((await db.getUserByUsername("demo"))?.id).toBe("seed-demo");
    expect((await db.getUserByUsername("DEMO"))?.id).toBe("seed-demo");
  });

  it("returns null for an unknown username", async () => {
    expect(await getMockDb().getUserByUsername("nobody")).toBeNull();
  });
});

describe("setUsername", () => {
  it("claims a free username", async () => {
    const db = getMockDb();
    const res = await db.setUsername("seed-jane", "janet");
    expect(res).toEqual({ ok: true, user: expect.objectContaining({ username: "janet" }) });
  });

  it("rejects a username taken by another row", async () => {
    const db = getMockDb();
    expect(await db.setUsername("seed-jane", "demo")).toEqual({ ok: false, reason: "taken" });
  });

  it("treats re-typing your own username as a no-op success", async () => {
    const db = getMockDb();
    expect(await db.setUsername("seed-demo", "demo")).toEqual({
      ok: true,
      user: expect.objectContaining({ id: "seed-demo", username: "demo" }),
    });
  });
});

describe("ensureUser with a username", () => {
  it("keeps a free username on a new row", async () => {
    const db = getMockDb();
    const u = await db.ensureUser({ id: "u-new", email: "new@x.co", username: "fresh" });
    expect(u.username).toBe("fresh");
  });

  it("drops a taken username to null rather than failing", async () => {
    const db = getMockDb();
    const u = await db.ensureUser({ id: "u-dup", email: "dup@x.co", username: "demo" });
    expect(u.username).toBeNull();
  });
});

describe("deleteUser", () => {
  it("removes the row", async () => {
    const db = getMockDb();
    await db.deleteUser("seed-jane");
    expect(await db.getUserById("seed-jane")).toBeNull();
  });
});
