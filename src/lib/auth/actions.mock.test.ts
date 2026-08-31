import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Sign-up and password reset on the mock database, which has no Supabase to
 * fall back on.
 *
 * The bug this guards against: an email that already had an account was signed
 * straight in, so a mistyped sign-up silently handed over someone else's
 * session instead of reporting the collision.
 */

const { redirect, ensureUser } = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`REDIRECT ${to}`), { redirectTo: to });
  }),
  ensureUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies: () => ({ set: vi.fn(), delete: vi.fn() }) }));
vi.mock("./session", () => ({
  MOCK_SESSION_COOKIE: "rf_mock_session",
  RECOVERY_COOKIE: "rf_recovery",
  RECOVERY_COOKIE_PATH: "/reset-password",
  getSession: vi.fn().mockResolvedValue({ id: "seed-demo", email: "demo@example.com" }),
}));

const { getUserByUsername, getUserByEmail } = vi.hoisted(() => ({
  getUserByUsername: vi.fn(),
  getUserByEmail: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  usingMockDb: () => true,
  getDb: () => ({ getUserByUsername, getUserByEmail, ensureUser }),
}));

const { signUpWithPassword, requestPasswordReset, resetPassword } = await import("./actions");

const CREDENTIALS = {
  username: "newbie",
  email: "new@example.com",
  password: "hunter22",
  confirm: "hunter22",
};

async function runAction(
  action: (prev: never, fd: FormData) => Promise<unknown>,
  fields: Record<string, string>,
) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  try {
    return { state: (await action({} as never, fd)) as Record<string, unknown> };
  } catch (error) {
    const to = (error as { redirectTo?: string }).redirectTo;
    if (to) return { redirectTo: to };
    throw error;
  }
}

const run = (fields: Record<string, string>) => runAction(signUpWithPassword, fields);

beforeEach(() => {
  vi.clearAllMocks();
  getUserByUsername.mockResolvedValue(null);
  getUserByEmail.mockResolvedValue(null);
  ensureUser.mockImplementation(async (input: { id: string }) => ({ ...input }));
});

describe("signUpWithPassword (mock db)", () => {
  it("creates the account and signs in when both fields are free", async () => {
    expect(await run(CREDENTIALS)).toEqual({ redirectTo: "/" });
    expect(ensureUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: "new@example.com", username: "newbie" }),
    );
  });

  it("rejects an email that already has an account instead of signing it in", async () => {
    getUserByEmail.mockResolvedValue({ id: "seed-demo", deleted_at: null });
    expect(await run(CREDENTIALS)).toEqual({ state: { error: "emailInUse" } });
    expect(ensureUser).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("rejects a taken username", async () => {
    getUserByUsername.mockResolvedValue({ id: "seed-demo" });
    expect(await run(CREDENTIALS)).toEqual({ state: { error: "usernameUnavailable" } });
    expect(ensureUser).not.toHaveBeenCalled();
  });
});

describe("password reset (mock db)", () => {
  it("says reset is unavailable rather than pretending a mail went out", async () => {
    expect(await runAction(requestPasswordReset, { email: "demo@example.com" })).toEqual({
      state: { error: "resetUnavailable" },
    });
  });

  it("still rejects a malformed address first", async () => {
    expect(await runAction(requestPasswordReset, { email: "nobody" })).toEqual({
      state: { error: "invalidEmail" },
    });
  });

  it("cannot set a new password either", async () => {
    expect(
      await runAction(resetPassword, { password: "hunter22", confirm: "hunter22" }),
    ).toEqual({ state: { error: "resetUnavailable" } });
    expect(redirect).not.toHaveBeenCalled();
  });
});
