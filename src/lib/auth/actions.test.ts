import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression cover for the sign-up flow's live (Supabase) branch.
 *
 * The bug these guard against: `signUp` was called for its error only, so a
 * project with "Confirm email" ON — which creates the account but issues no
 * session — fell through to `redirect("/")`. The app layout then found no
 * session and bounced back to /login with nothing shown, so sign-up looked
 * silently broken.
 */

const { redirect, signUp, signInWithPassword: signIn } = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`REDIRECT ${to}`), { redirectTo: to });
  }),
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies: () => ({ set: vi.fn(), delete: vi.fn() }) }));
vi.mock("./session", () => ({ MOCK_SESSION_COOKIE: "rf_mock_session" }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => ({ auth: { signUp, signInWithPassword: signIn } }),
}));
const { getUserByUsername, getUserByEmail } = vi.hoisted(() => ({
  getUserByUsername: vi.fn(),
  getUserByEmail: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  usingMockDb: () => false,
  getDb: () => ({ getUserByUsername, getUserByEmail }),
}));

const { signUpWithPassword, signInWithPassword } = await import("./actions");

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

/** Server actions signal navigation by throwing; separate that from a return. */
async function run(
  action: (prev: never, fd: FormData) => Promise<unknown>,
  fields: Record<string, string>,
) {
  try {
    return { state: (await action({} as never, form(fields))) as Record<string, unknown> };
  } catch (error) {
    const to = (error as { redirectTo?: string }).redirectTo;
    if (to) return { redirectTo: to };
    throw error;
  }
}

const CREDENTIALS = {
  identifier: "new@example.com",
  username: "newbie",
  email: "new@example.com",
  password: "hunter22",
  confirm: "hunter22",
};

beforeEach(() => {
  vi.clearAllMocks();
  getUserByUsername.mockResolvedValue(null); // username free by default
  getUserByEmail.mockResolvedValue(null); // no matching (or closed) account by default
});

describe("signUpWithPassword", () => {
  it("signs the user straight in when Supabase returns a session", async () => {
    signUp.mockResolvedValue({
      data: { user: { id: "u1" }, session: { access_token: "t" } },
      error: null,
    });

    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({ redirectTo: "/" });
  });

  it("reports pending confirmation instead of redirecting when no session comes back", async () => {
    // "Confirm email" ON: account created, session withheld. This is the case
    // that used to redirect into a bounce.
    signUp.mockResolvedValue({
      data: { user: { id: "u1" }, session: null },
      error: null,
    });

    const result = await run(signUpWithPassword, CREDENTIALS);

    expect(result).toEqual({
      state: { pendingConfirmation: true, email: "new@example.com" },
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("localizes a Supabase failure rather than redirecting", async () => {
    signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "over_email_send_rate_limit", message: "email rate limit exceeded" },
    });

    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({
      state: { error: "emailRateLimited" },
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("rejects a short password without calling Supabase", async () => {
    const short = { ...CREDENTIALS, password: "abc12", confirm: "abc12" };
    expect(await run(signUpWithPassword, short)).toEqual({
      state: { error: "passwordTooShort" },
    });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("rejects a taken username before calling Supabase", async () => {
    getUserByUsername.mockResolvedValue({ id: "other" });
    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({
      state: { error: "usernameUnavailable" },
    });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("passes the username to Supabase as metadata", async () => {
    signUp.mockResolvedValue({
      data: { user: { id: "u1" }, session: { access_token: "t" } },
      error: null,
    });
    await run(signUpWithPassword, CREDENTIALS);
    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ data: { username: "newbie" } }),
      }),
    );
  });

  it("clears back to a blank form on the restart intent", async () => {
    expect(await run(signUpWithPassword, { intent: "restart" })).toEqual({ state: {} });
    expect(signUp).not.toHaveBeenCalled();
  });
});

describe("signInWithPassword", () => {
  it("redirects home on success with an email identifier", async () => {
    signIn.mockResolvedValue({ data: { session: { access_token: "t" } }, error: null });
    expect(await run(signInWithPassword, { identifier: "a@b.co", password: "x" })).toEqual({
      redirectTo: "/",
    });
    expect(getUserByUsername).not.toHaveBeenCalled();
    expect(signIn).toHaveBeenCalledWith({ email: "a@b.co", password: "x" });
  });

  it("resolves a username to its email before authenticating", async () => {
    getUserByUsername.mockResolvedValue({ email: "sara@b.co" });
    signIn.mockResolvedValue({ data: { session: { access_token: "t" } }, error: null });
    expect(await run(signInWithPassword, { identifier: "sara_a", password: "x" })).toEqual({
      redirectTo: "/",
    });
    expect(getUserByUsername).toHaveBeenCalledWith("sara_a");
    expect(signIn).toHaveBeenCalledWith({ email: "sara@b.co", password: "x" });
  });

  it("returns vague invalidCredentials for an unknown username", async () => {
    getUserByUsername.mockResolvedValue(null);
    expect(await run(signInWithPassword, { identifier: "ghost", password: "x" })).toEqual({
      state: { error: "invalidCredentials" },
    });
    expect(signIn).not.toHaveBeenCalled();
  });
});
