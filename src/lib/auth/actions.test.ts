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

const { redirect, signUp, signInWithPassword: signIn, resetPasswordForEmail, updateUser, signOut } =
  vi.hoisted(() => ({
    redirect: vi.fn((to: string) => {
      throw Object.assign(new Error(`REDIRECT ${to}`), { redirectTo: to });
    }),
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  }));

vi.mock("next/navigation", () => ({ redirect }));
const { cookieGet, cookieDelete } = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  cookieDelete: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: () => ({ set: vi.fn(), get: cookieGet, delete: cookieDelete }),
}));
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("./session", () => ({
  MOCK_SESSION_COOKIE: "rf_mock_session",
  RECOVERY_COOKIE: "rf_recovery",
  RECOVERY_COOKIE_PATH: "/reset-password",
  getSession,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => ({
    auth: {
      signUp,
      signInWithPassword: signIn,
      resetPasswordForEmail,
      updateUser,
      signOut,
    },
  }),
}));
const { getUserByUsername, getUserByEmail } = vi.hoisted(() => ({
  getUserByUsername: vi.fn(),
  getUserByEmail: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  usingMockDb: () => false,
  getDb: () => ({ getUserByUsername, getUserByEmail }),
}));

const { signUpWithPassword, signInWithPassword, requestPasswordReset, resetPassword } =
  await import("./actions");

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
  getSession.mockResolvedValue({ id: "u1", email: "new@example.com" }); // recovery session live
  cookieGet.mockReturnValue({ name: "rf_recovery", value: "1" }); // arrived via a recovery link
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
      data: { user: { id: "u1", identities: [{ id: "i1" }] }, session: null },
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

  it("rejects an email that already has an account before calling Supabase", async () => {
    getUserByEmail.mockResolvedValue({ id: "other", deleted_at: null });
    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({
      state: { error: "emailInUse" },
    });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("treats a closed account's email as taken, since its auth identity remains", async () => {
    getUserByEmail.mockResolvedValue({ id: "other", deleted_at: "2026-01-01T00:00:00Z" });
    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({
      state: { error: "emailInUse" },
    });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("reports the username first when both it and the email are taken", async () => {
    // Matches the on-screen field order, so the reported error is the topmost
    // bad field rather than whichever lookup happened to run.
    getUserByUsername.mockResolvedValue({ id: "other" });
    getUserByEmail.mockResolvedValue({ id: "other" });
    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({
      state: { error: "usernameUnavailable" },
    });
  });

  it("reads an empty identities array as an already-registered email", async () => {
    // Anti-enumeration: for a duplicate address Supabase returns success with a
    // decoy user and no identities. Without this the form would claim a
    // confirmation mail was sent for an account that was never created.
    signUp.mockResolvedValue({
      data: { user: { id: "u1", identities: [] }, session: null },
      error: null,
    });

    expect(await run(signUpWithPassword, CREDENTIALS)).toEqual({
      state: { error: "emailInUse" },
    });
    expect(redirect).not.toHaveBeenCalled();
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

describe("requestPasswordReset", () => {
  it("mails a recovery link pointing at the reset page", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });

    expect(await run(requestPasswordReset, { email: "sara@b.co" })).toEqual({
      state: { resetSent: true, email: "sara@b.co" },
    });
    expect(resetPasswordForEmail).toHaveBeenCalledWith("sara@b.co", {
      redirectTo: expect.stringContaining("/auth/callback?next=/reset-password"),
    });
  });

  it("reports the same result for an address with no account", async () => {
    // Deliberate: Supabase reports success either way, and our users table has
    // no row for an unconfirmed sign-up, so a "no such account" notice would be
    // wrong for real users.
    getUserByEmail.mockResolvedValue(null);
    resetPasswordForEmail.mockResolvedValue({ error: null });

    expect(await run(requestPasswordReset, { email: "ghost@b.co" })).toEqual({
      state: { resetSent: true, email: "ghost@b.co" },
    });
  });

  it("rejects a malformed address without mailing anything", async () => {
    expect(await run(requestPasswordReset, { email: "nobody" })).toEqual({
      state: { error: "invalidEmail" },
    });
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("localizes a Supabase failure", async () => {
    resetPasswordForEmail.mockResolvedValue({
      error: { code: "over_email_send_rate_limit", message: "email rate limit exceeded" },
    });

    expect(await run(requestPasswordReset, { email: "sara@b.co" })).toEqual({
      state: { error: "emailRateLimited" },
    });
  });
});

describe("resetPassword", () => {
  it("saves the new password and evicts the other sessions", async () => {
    updateUser.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: null });

    expect(
      await run(resetPassword, { password: "hunter22", confirm: "hunter22" }),
    ).toEqual({ redirectTo: "/" });
    expect(updateUser).toHaveBeenCalledWith({ password: "hunter22" });
    // A reset prompted by a compromise has to log out whoever prompted it.
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
    // One link, one password: the marker is spent.
    expect(cookieDelete).toHaveBeenCalledWith({
      name: "rf_recovery",
      path: "/reset-password",
    });
  });

  it("refuses an ordinary session with no recovery marker", async () => {
    // The whole point of the marker: a session alone must not authorize setting
    // a password without knowing the old one. On a stolen cookie that would
    // hand over the account and evict the owner from every other session.
    cookieGet.mockReturnValue(undefined);

    expect(
      await run(resetPassword, { password: "hunter22", confirm: "hunter22" }),
    ).toEqual({ state: { error: "resetExpired" } });
    expect(updateUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("leaves the marker spendable when Supabase rejects the password", async () => {
    // Otherwise one weak-password attempt burns the link and the user has to
    // request a new mail to try again.
    updateUser.mockResolvedValue({
      error: { code: "weak_password", message: "Password is too weak" },
    });

    await run(resetPassword, { password: "hunter22", confirm: "hunter22" });
    expect(cookieDelete).not.toHaveBeenCalled();
  });

  it("rejects a short password without calling Supabase", async () => {
    expect(await run(resetPassword, { password: "abc12", confirm: "abc12" })).toEqual({
      state: { error: "passwordTooShort" },
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("rejects a mismatched confirmation without calling Supabase", async () => {
    expect(await run(resetPassword, { password: "hunter22", confirm: "hunter23" })).toEqual({
      state: { error: "passwordMismatch" },
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("reports an expired link when the recovery session is gone", async () => {
    getSession.mockResolvedValue(null);

    expect(
      await run(resetPassword, { password: "hunter22", confirm: "hunter22" }),
    ).toEqual({ state: { error: "resetExpired" } });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("localizes a Supabase failure instead of redirecting", async () => {
    updateUser.mockResolvedValue({
      error: { code: "weak_password", message: "Password is too weak" },
    });

    expect(
      await run(resetPassword, { password: "hunter22", confirm: "hunter22" }),
    ).toEqual({ state: { error: "passwordTooShort" } });
    expect(redirect).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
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
