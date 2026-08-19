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
vi.mock("@/lib/db", () => ({
  usingMockDb: () => false,
  getDb: () => {
    throw new Error("live mode must not touch the mock db");
  },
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

const CREDENTIALS = { email: "new@example.com", password: "hunter22" };

beforeEach(() => {
  vi.clearAllMocks();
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
    expect(await run(signUpWithPassword, { email: "a@b.co", password: "abc12" })).toEqual({
      state: { error: "passwordTooShort" },
    });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("clears back to a blank form on the restart intent", async () => {
    expect(await run(signUpWithPassword, { intent: "restart" })).toEqual({ state: {} });
    expect(signUp).not.toHaveBeenCalled();
  });
});

describe("signInWithPassword", () => {
  it("redirects home on success", async () => {
    signIn.mockResolvedValue({ data: { session: { access_token: "t" } }, error: null });

    expect(await run(signInWithPassword, CREDENTIALS)).toEqual({ redirectTo: "/" });
  });

  it("names an unconfirmed address instead of blaming the password", async () => {
    signIn.mockResolvedValue({
      data: { session: null },
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });

    expect(await run(signInWithPassword, CREDENTIALS)).toEqual({
      state: { error: "emailNotConfirmed" },
    });
  });

  it("stays vague about which half of a wrong credential pair failed", async () => {
    signIn.mockResolvedValue({
      data: { session: null },
      error: { code: "invalid_credentials", message: "Invalid login credentials" },
    });

    expect(await run(signInWithPassword, CREDENTIALS)).toEqual({
      state: { error: "invalidCredentials" },
    });
  });
});
