# Account Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a real username with username-or-email sign-in and password confirmation at sign-up, and turn the read-only `/profile` into a full account page (username editor, password change, plan cancel/resume, billing history, delete account).

**Architecture:** Two stages behind one migration. Stage 1 adds the `username` column and dual-identifier sign-in; Stage 2 rebuilds `/profile` as a server component composing one card per concern, backed by new account/billing server actions. Pure logic (username rules, validators, currency formatting) is TDD'd in `src/lib/**`; everything touching Supabase or Stripe is written against their types, kept working in mock mode, and reported untested where a live service is required.

**Tech Stack:** Next.js 14 App Router (server components + server actions), TypeScript, Supabase (`@supabase/ssr` + service-role client), Stripe SDK `^16.12.0`, Vitest (node env, `@/*` alias), Tailwind + Radix UI, bilingual dictionaries (`en`/`ar`).

**Spec:** [docs/superpowers/specs/2026-08-26-account-management-design.md](../specs/2026-08-26-account-management-design.md)

## Global Constraints

- **No new environment variables.** The only ops steps are running the migration and enabling two Stripe webhook events.
- **Both dictionaries or tsc fails.** `ar` is typed `export const ar: Dictionary` where `Dictionary = typeof en`. Every key added to `en` must be added to `ar` in the same shape.
- **Error codes resolve through a `keyof`-bound helper** (`authErrorText` for auth, a new `problemText` for profile). An untranslated code must be a compile error, never a rendered `undefined`.
- **Mock mode must stay fully usable.** Every server action branches on `usingMockDb()` (`= !(isSupabaseConfigured() && hasServiceRole())`). No Supabase or Stripe key is required to click through the whole surface.
- **`username_lower` is never on `AppUser`.** It is a generated stored column. Keeping it off the type is what stops `updateUser`'s `Partial<AppUser>` passthrough from writing to it.
- **Username lookups use `.eq("username_lower", value.toLowerCase())`** — never `.ilike("username", …)`. `_` is both a legal username character and a `LIKE` wildcard.
- **Username rules (verbatim):** `USERNAME_MIN = 3`, `USERNAME_MAX = 30`, charset `[A-Za-z0-9_]`, casing preserved, matched case-insensitively. Excludes `@` so "identifier contains `@` ⇒ email" is a total rule.
- **`PASSWORD_MIN_LENGTH = 6`**, imported from `src/lib/auth/errors.ts` — do not redefine it.
- **Stripe SDK is pinned at `^16.12.0`.** `current_period_end` sits directly on `Stripe.Subscription`; it moves under `items` in v18, so an SDK bump revisits every use.
- **Tests** live beside their unit as `*.test.ts`, import via the `@/` alias, run under Vitest's node environment. Run a single file with `npx vitest run <path>`.
- **Commit after every task** (after its tests pass), using the message in the task's final step.

---

# Stage 1 — Username + email dual sign-in

### Task 1: Schema foundation — migration, `AppUser`, DB field mirroring

Adds all columns for both stages in one migration and threads the four new fields through the type and both backends. No new behavior; the deliverable is "the app still builds and every `AppUser` carries the new fields."

**Files:**
- Create: `supabase/migrations/0004_account_management.sql`
- Modify: `src/lib/types.ts` (the `AppUser` interface, around lines 8-18)
- Modify: `src/lib/db/supabase.ts` (`rowToUser`, lines 19-30)
- Modify: `src/lib/db/mock.ts` (the `admin`, `demo`, `jane` seed literals, and the `ensureUser` new-row literal)

**Interfaces:**
- Produces: `AppUser` with `username: string | null`, `subscription_status: string | null`, `cancel_at_period_end: boolean`, `current_period_end: string | null`.

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/0004_account_management.sql`:

```sql
-- Account management (username + email sign-in, subscription state).
-- Run once in the Supabase SQL editor. Every column is nullable or defaulted,
-- so existing rows and every current reader keep working untouched.
alter table public.users
  add column if not exists username             text,
  add column if not exists username_lower       text generated always as (lower(username)) stored,
  add column if not exists subscription_status  text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists current_period_end   timestamptz;

-- Case-insensitive uniqueness on the generated column. Postgres allows many
-- NULLs under a unique index, so accounts without a username coexist.
create unique index if not exists users_username_lower_idx
  on public.users (username_lower);
```

- [ ] **Step 2: Extend `AppUser`**

In `src/lib/types.ts`, add to the `AppUser` interface (after `is_pro`):

```ts
  username: string | null;              // as typed; matched case-insensitively
  subscription_status: string | null;   // Stripe's own value, verbatim
  cancel_at_period_end: boolean;
  current_period_end: string | null;    // ISO
```

Do **not** add `username_lower` — it is a generated storage detail.

- [ ] **Step 3: Mirror the fields in `rowToUser`**

In `src/lib/db/supabase.ts`, extend `rowToUser` (keep the existing fields):

```ts
function rowToUser(row: any): AppUser {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    scan_credits: row.scan_credits,
    is_pro: row.is_pro,
    username: row.username ?? null,
    subscription_status: row.subscription_status ?? null,
    cancel_at_period_end: row.cancel_at_period_end ?? false,
    current_period_end: row.current_period_end ?? null,
    stripe_customer_id: row.stripe_customer_id ?? null,
    stripe_subscription_id: row.stripe_subscription_id ?? null,
    created_at: row.created_at,
  };
}
```

- [ ] **Step 4: Give the mock seeds usernames and the new fields**

In `src/lib/db/mock.ts`, add to each seed user literal (`admin`, `demo`, `jane`) and the `ensureUser` new-row literal the four fields. Use usernames `admin`, `demo`, `jane` respectively (a seeded `admin` is fine — the reserved list is enforced on user input, not seeds):

```ts
// admin literal — add:
    username: "admin",
    subscription_status: null,
    cancel_at_period_end: false,
    current_period_end: null,
// demo literal — add:
    username: "demo",
    subscription_status: null,
    cancel_at_period_end: false,
    current_period_end: null,
// jane literal — add (jane is pro, so give her a live-looking status):
    username: "jane",
    subscription_status: "active",
    cancel_at_period_end: false,
    current_period_end: daysAgo(-16), // ~16 days in the future
```

In `ensureUser`'s new-user literal, add `username: null` plus the three subscription fields defaulted to `null`/`false`/`null`. (Task 3 revisits `ensureUser` to accept a username; for now default it.)

- [ ] **Step 5: Verify the build**

Run: `npx tsc --noEmit`
Expected: PASS. If it fails, it will be a missing field on an `AppUser` literal — add the four fields there.

- [ ] **Step 6: Run the existing tests**

Run: `npx vitest run`
Expected: PASS — no behavior changed. (`errors.test.ts` and `actions.test.ts` still call the old sign-up signature; they are updated in Tasks 4 and 5.)

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0004_account_management.sql src/lib/types.ts src/lib/db/supabase.ts src/lib/db/mock.ts
git commit -m "feat(account): add username + subscription columns and thread through types"
```

---

### Task 2: `normalizeUsername` + `isReservedUsername`

Pure, unit-tested. The one source of truth for the username rules, imported by validation, session provisioning, and the profile editor.

**Files:**
- Create: `src/lib/account/username.ts`
- Test: `src/lib/account/username.test.ts`

**Interfaces:**
- Produces:
  - `USERNAME_MIN = 3`, `USERNAME_MAX = 30` (constants)
  - `normalizeUsername(value: unknown): string | null` — trims, then returns the trimmed value if 3-30 chars of `[A-Za-z0-9_]`, else `null`. Casing preserved.
  - `isReservedUsername(username: string): boolean` — case-insensitive membership.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/account/username.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  USERNAME_MIN,
  USERNAME_MAX,
  normalizeUsername,
  isReservedUsername,
} from "@/lib/account/username";

describe("normalizeUsername", () => {
  it("accepts letters, numbers and underscores", () => {
    expect(normalizeUsername("sara_a")).toBe("sara_a");
    expect(normalizeUsername("User_123")).toBe("User_123");
  });

  it("preserves casing", () => {
    expect(normalizeUsername("Sara_A")).toBe("Sara_A");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeUsername("  sara  ")).toBe("sara");
  });

  it("accepts the min and max lengths", () => {
    expect(normalizeUsername("a".repeat(USERNAME_MIN))).toBe("a".repeat(USERNAME_MIN));
    expect(normalizeUsername("a".repeat(USERNAME_MAX))).toBe("a".repeat(USERNAME_MAX));
  });

  it.each(["", "  ", "ab", "a".repeat(USERNAME_MAX + 1)])(
    "rejects out-of-bounds input %o",
    (value) => {
      expect(normalizeUsername(value)).toBeNull();
    },
  );

  it.each(["sara a", "sara@b", "sara-a", "sara.a", "café", "emoji😀"])(
    "rejects illegal characters in %o",
    (value) => {
      expect(normalizeUsername(value)).toBeNull();
    },
  );

  it.each([null, undefined, 42, {}])("rejects non-strings %o", (value) => {
    expect(normalizeUsername(value)).toBeNull();
  });
});

describe("isReservedUsername", () => {
  it.each(["admin", "ADMIN", "  Admin  ", "support", "redflag", "billing"])(
    "reserves %o case- and whitespace-insensitively",
    (value) => {
      expect(isReservedUsername(value)).toBe(true);
    },
  );

  it("allows an ordinary name", () => {
    expect(isReservedUsername("sara_a")).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/account/username.test.ts`
Expected: FAIL — cannot resolve `@/lib/account/username`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/account/username.ts`:

```ts
/**
 * The one source of truth for username rules. Pure and Supabase-free so it can
 * be unit-tested and imported by both the client form and server actions.
 *
 * The charset excluding `@` is load-bearing: it is what makes "an identifier
 * containing @ is an email, one without is a username" a total rule with no
 * second reading (see auth sign-in).
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

const USERNAME_RE = /^[A-Za-z0-9_]+$/;

/** Names we keep for ourselves — impersonation risks, not routing ones. */
const RESERVED = new Set([
  "admin",
  "administrator",
  "superadmin",
  "root",
  "support",
  "help",
  "staff",
  "team",
  "security",
  "billing",
  "redflag",
  "official",
  "noreply",
  "system",
  "moderator",
]);

/** Trim, then return the value if 3-30 chars of [A-Za-z0-9_]; else null. */
export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < USERNAME_MIN || trimmed.length > USERNAME_MAX) return null;
  if (!USERNAME_RE.test(trimmed)) return null;
  return trimmed;
}

/** Case-insensitive membership in the reserved list. */
export function isReservedUsername(username: string): boolean {
  return RESERVED.has(username.trim().toLowerCase());
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/lib/account/username.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/account/username.ts src/lib/account/username.test.ts
git commit -m "feat(account): add normalizeUsername and isReservedUsername"
```

---

### Task 3: Database methods — lookup, claim, delete; fix `updateUser`; `ensureUser` takes a username

Adds the username-aware storage contract to both backends, unit-tests the mock implementation, and fixes the pre-existing `updateUser` error-swallowing defect.

**Files:**
- Modify: `src/lib/db/index.ts` (the `Database` interface)
- Modify: `src/lib/db/supabase.ts` (`ensureUser`, `updateUser`, add three methods)
- Modify: `src/lib/db/mock.ts` (`ensureUser`, add three methods)
- Test: `src/lib/db/mock.test.ts` (create)

**Interfaces:**
- Consumes: `normalizeUsername` is *not* used here — callers normalize before calling.
- Produces (on `Database`):
  - `getUserByUsername(username: string): Promise<AppUser | null>` — case-insensitive.
  - `setUsername(id: string, username: string): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }>`
  - `deleteUser(id: string): Promise<void>`
  - `ensureUser(input: { id: string; email: string; username?: string | null }): Promise<AppUser>` — username optional; a colliding username is dropped to `null` rather than failing the insert.

- [ ] **Step 1: Write the failing mock tests**

Create `src/lib/db/mock.test.ts`:

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { getMockDb } from "@/lib/db/mock";

// The mock persists its store on globalThis to survive HMR. Reset it before
// each test so every case starts from the known seed (demo/admin/jane).
beforeEach(() => {
  (globalThis as unknown as { __redflagStore?: unknown }).__redflagStore = undefined;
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/db/mock.test.ts`
Expected: FAIL — `getUserByUsername`/`setUsername`/`deleteUser` are not functions.

- [ ] **Step 3: Extend the `Database` interface**

In `src/lib/db/index.ts`, change the `ensureUser` signature and add three methods (place beside the other user methods):

```ts
  /** Ensure a `users` row exists for an authenticated identity. */
  ensureUser(input: {
    id: string;
    email: string;
    username?: string | null;
  }): Promise<AppUser>;
  /** Case-insensitive username lookup. Server-only; used to resolve sign-in. */
  getUserByUsername(username: string): Promise<AppUser | null>;
  /** Claim a username. "taken" is a domain outcome, not an exception. */
  setUsername(
    id: string,
    username: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }>;
  /** Remove a user row (mock mode; live uses the auth admin cascade). */
  deleteUser(id: string): Promise<void>;
```

- [ ] **Step 4: Implement in the mock backend**

In `src/lib/db/mock.ts`, update `ensureUser` to accept and claim a username, and add the three methods to `MockDatabase`:

```ts
  async ensureUser(input: {
    id: string;
    email: string;
    username?: string | null;
  }): Promise<AppUser> {
    const existing = await this.getUserByEmail(input.email);
    if (existing) return existing;
    // Drop a colliding username rather than failing the account.
    let username = input.username ?? null;
    if (username && (await this.getUserByUsername(username))) username = null;
    const user: AppUser = {
      id: input.id,
      email: input.email,
      ...defaultsForEmail(input.email),
      username,
      subscription_status: null,
      cancel_at_period_end: false,
      current_period_end: null,
      stripe_customer_id: null,
      stripe_subscription_id: null,
      created_at: new Date().toISOString(),
    };
    store().users.set(user.id, user);
    return user;
  }

  async getUserByUsername(username: string): Promise<AppUser | null> {
    const target = username.trim().toLowerCase();
    for (const u of store().users.values()) {
      if (u.username && u.username.toLowerCase() === target) return u;
    }
    return null;
  }

  async setUsername(
    id: string,
    username: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }> {
    const current = store().users.get(id);
    if (!current) throw new Error(`setUsername: no user ${id}`);
    const owner = await this.getUserByUsername(username);
    if (owner && owner.id !== id) return { ok: false, reason: "taken" };
    const updated = { ...current, username };
    store().users.set(id, updated);
    return { ok: true, user: updated };
  }

  async deleteUser(id: string): Promise<void> {
    store().users.delete(id);
  }
```

(Delete the old `ensureUser` in this file — its literal is replaced by the one above.)

- [ ] **Step 5: Run the mock tests to green**

Run: `npx vitest run src/lib/db/mock.test.ts`
Expected: PASS.

- [ ] **Step 6: Implement in the Supabase backend + fix `updateUser`**

In `src/lib/db/supabase.ts`, replace `ensureUser` and `updateUser`, and add the three methods:

```ts
  async ensureUser(input: {
    id: string;
    email: string;
    username?: string | null;
  }): Promise<AppUser> {
    const existing = await this.getUserById(input.id);
    if (existing) return existing;

    const email = input.email.trim().toLowerCase();
    const defaults = defaultsForEmail(email);
    const base = { id: input.id, email, ...defaults };
    const withName = input.username ? { ...base, username: input.username } : base;

    let { data, error } = await this.client
      .from("users")
      .upsert(withName, { onConflict: "id", ignoreDuplicates: false })
      .select("*")
      .single();

    // 23505 = unique_violation on username_lower. An account is worth more than
    // the name on it: retry without the username rather than leave a confirmed
    // auth user with no application row.
    if (error && (error as { code?: string }).code === "23505" && input.username) {
      ({ data, error } = await this.client
        .from("users")
        .upsert(base, { onConflict: "id", ignoreDuplicates: false })
        .select("*")
        .single());
    }
    if (error) throw error;
    return rowToUser(data);
  }

  async updateUser(
    id: string,
    patch: Partial<AppUser>,
  ): Promise<AppUser | null> {
    // Surface the error instead of swallowing it: a rejected write must be
    // distinguishable from a missing row. In the webhook a throw returns
    // non-2xx and Stripe retries, where a silent null would lose the update.
    const { data, error } = await this.client
      .from("users")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? rowToUser(data) : null;
  }

  async getUserByUsername(username: string): Promise<AppUser | null> {
    const { data } = await this.client
      .from("users")
      .select("*")
      .eq("username_lower", username.trim().toLowerCase())
      .maybeSingle();
    return data ? rowToUser(data) : null;
  }

  async setUsername(
    id: string,
    username: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }> {
    const { data, error } = await this.client
      .from("users")
      .update({ username })
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      if ((error as { code?: string }).code === "23505") {
        return { ok: false, reason: "taken" };
      }
      throw error;
    }
    return { ok: true, user: rowToUser(data) };
  }

  async deleteUser(id: string): Promise<void> {
    const { error } = await this.client.from("users").delete().eq("id", id);
    if (error) throw error;
  }
```

- [ ] **Step 7: Verify the build and the full suite**

Run: `npx tsc --noEmit && npx vitest run`
Expected: PASS (existing `errors.test.ts`/`actions.test.ts` still on old signatures — updated next).

- [ ] **Step 8: Commit**

```bash
git add src/lib/db/index.ts src/lib/db/supabase.ts src/lib/db/mock.ts src/lib/db/mock.test.ts
git commit -m "feat(account): username lookup/claim/delete DB methods; fix updateUser error swallowing"
```

---

### Task 4: `validateSignUpInput` object argument + new error codes

Pure. Refactor the validator to an object argument, add the three codes, and enforce the field-order precedence. Update the existing test first (red before green).

**Files:**
- Modify: `src/lib/auth/errors.ts`
- Modify: `src/lib/auth/errors.test.ts`

**Interfaces:**
- Consumes: `normalizeUsername`, `isReservedUsername` from `@/lib/account/username`.
- Produces:
  - `interface SignUpInput { username: string; email: string; password: string; confirm: string }`
  - `validateSignUpInput(input: SignUpInput): AuthErrorCode | null`
  - `validateSignInInput(identifier: string, password: string): AuthErrorCode | null` (param renamed; behavior unchanged)
  - New `AuthErrorCode` members: `usernameInvalid`, `usernameUnavailable`, `passwordMismatch`.

- [ ] **Step 1: Update the existing tests to the new shape (red)**

In `src/lib/auth/errors.test.ts`, replace the `validateSignUpInput` describe block and the `validateSignInInput` block:

```ts
const goodSignUp = {
  username: "sara_a",
  email: "a@b.co",
  password: "hunter2",
  confirm: "hunter2",
};

describe("validateSignUpInput", () => {
  it("accepts a well-formed submission", () => {
    expect(validateSignUpInput(goodSignUp)).toBeNull();
  });

  it("accepts a password of exactly the minimum length", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH);
    expect(validateSignUpInput({ ...goodSignUp, password: pw, confirm: pw })).toBeNull();
  });

  it.each(["", "ab", "sara a", "sara@b"])("rejects the username %o", (username) => {
    expect(validateSignUpInput({ ...goodSignUp, username })).toBe("usernameInvalid");
  });

  it("rejects a reserved username", () => {
    expect(validateSignUpInput({ ...goodSignUp, username: "admin" })).toBe(
      "usernameUnavailable",
    );
  });

  it.each(["", "   ", "nobody", "@b.co", "a@"])("rejects the address %o", (email) => {
    expect(validateSignUpInput({ ...goodSignUp, email })).toBe("invalidEmail");
  });

  it("reports a short password as short", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH - 1);
    expect(validateSignUpInput({ ...goodSignUp, password: pw, confirm: pw })).toBe(
      "passwordTooShort",
    );
  });

  it("reports mismatched confirmation", () => {
    expect(validateSignUpInput({ ...goodSignUp, confirm: "different" })).toBe(
      "passwordMismatch",
    );
  });

  it("checks fields top-to-bottom: username before email", () => {
    expect(validateSignUpInput({ username: "", email: "", password: "", confirm: "" })).toBe(
      "usernameInvalid",
    );
  });

  it("checks email before password", () => {
    expect(
      validateSignUpInput({ username: "sara_a", email: "bad", password: "x", confirm: "y" }),
    ).toBe("invalidEmail");
  });
});

describe("validateSignInInput", () => {
  it("accepts any non-empty pair — the server decides if they match", () => {
    expect(validateSignInInput("sara_a", "x")).toBeNull();
    expect(validateSignInInput("a@b.co", "x")).toBeNull();
  });

  it.each([
    ["", "hunter2"],
    ["a@b.co", ""],
    ["   ", "hunter2"],
  ])("rejects (%o, %o) without hinting which half was wrong", (identifier, password) => {
    expect(validateSignInInput(identifier, password)).toBe("invalidCredentials");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/auth/errors.test.ts`
Expected: FAIL — `validateSignUpInput` still takes two string args; new codes not in the type.

- [ ] **Step 3: Implement the refactor**

In `src/lib/auth/errors.ts`:

1. Add an import at the top:

```ts
import { normalizeUsername, isReservedUsername } from "@/lib/account/username";
```

2. Add the three codes to the `AuthErrorCode` union:

```ts
  | "usernameInvalid"
  | "usernameUnavailable"
  | "passwordMismatch"
```

3. Replace `validateSignUpInput` and rename `validateSignInInput`'s first parameter:

```ts
export interface SignUpInput {
  username: string;
  email: string;
  password: string;
  confirm: string;
}

/**
 * Sign-up can be specific about what's wrong, because there's no account to
 * leak information about yet. Checks run in on-screen order so the reported
 * error is always the topmost bad field. The async "is this username taken?"
 * check lives in the action, which has the database.
 */
export function validateSignUpInput(input: SignUpInput): AuthErrorCode | null {
  const username = normalizeUsername(input.username);
  if (username === null) return "usernameInvalid";
  if (isReservedUsername(username)) return "usernameUnavailable";
  if (!looksLikeEmail(input.email.trim())) return "invalidEmail";
  if (input.password.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  if (input.password !== input.confirm) return "passwordMismatch";
  return null;
}

/**
 * Sign-in stays vague on purpose — saying which half was wrong tells an
 * attacker which accounts exist. `identifier` is a username or an email.
 */
export function validateSignInInput(
  identifier: string,
  password: string,
): AuthErrorCode | null {
  if (!identifier.trim() || !password) return "invalidCredentials";
  return null;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/lib/auth/errors.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth/errors.ts src/lib/auth/errors.test.ts
git commit -m "feat(auth): username+confirm sign-up validation with field-order precedence"
```

---

### Task 5: Auth actions — identifier resolution and username plumbing

Sign-in resolves a username to an email before authenticating; sign-up reads the username, pre-checks availability, and passes it as metadata; `getSession` re-validates the metadata on the way into the row.

**Files:**
- Modify: `src/lib/auth/actions.ts` (`signInWithPassword`, `signUpWithPassword`)
- Modify: `src/lib/auth/session.ts` (`getSession`)
- Modify: `src/lib/auth/actions.test.ts`

**Interfaces:**
- Consumes: `validateSignUpInput`, `validateSignInInput` (Task 4); `getUserByUsername`, `ensureUser(username?)` (Task 3); `normalizeUsername`, `isReservedUsername` (Task 2).
- Produces: form field contract — sign-in posts `identifier` + `password`; sign-up posts `username` + `email` + `password` + `confirm`. `AuthState` unchanged.

- [ ] **Step 1: Update the action tests (red)**

In `src/lib/auth/actions.test.ts`:

1. Give the `@/lib/db` mock a `getUserByUsername`:

```ts
const { getUserByUsername } = vi.hoisted(() => ({ getUserByUsername: vi.fn() }));

vi.mock("@/lib/db", () => ({
  usingMockDb: () => false,
  getDb: () => ({ getUserByUsername }),
}));
```

2. Add a username to `CREDENTIALS` and reset the new mock:

```ts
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
});
```

3. In every existing `signUpWithPassword` case, the form now needs `username`/`email`/`confirm`; `CREDENTIALS` already carries them. The "short password" case becomes:

```ts
  it("rejects a short password without calling Supabase", async () => {
    const short = { ...CREDENTIALS, password: "abc12", confirm: "abc12" };
    expect(await run(signUpWithPassword, short)).toEqual({
      state: { error: "passwordTooShort" },
    });
    expect(signUp).not.toHaveBeenCalled();
  });
```

4. Add sign-up availability + metadata cases:

```ts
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
```

5. Replace the `signInWithPassword` describe block to drive the identifier field:

```ts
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/auth/actions.test.ts`
Expected: FAIL — actions still read `email`, never call `getUserByUsername`, don't pass metadata.

- [ ] **Step 3: Rewrite `signInWithPassword`**

In `src/lib/auth/actions.ts`, replace the body:

```ts
export async function signInWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const identifier = String(formData.get("identifier") || "").trim();
  const password = String(formData.get("password") || "");
  const invalid = validateSignInInput(identifier, password);
  if (invalid) return { error: invalid };

  // A username has no "@" (enforced by the charset). Resolve it to an email;
  // an unknown one returns the same vague error as a wrong password.
  let email = identifier;
  if (!identifier.includes("@")) {
    const found = await getDb().getUserByUsername(identifier);
    if (!found) return { error: "invalidCredentials" };
    email = found.email;
  }

  if (usingMockDb()) {
    const user = await getDb().getUserByEmail(email);
    if (!user) return { error: "invalidCredentials" };
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const mapped = mapAuthError(error);
    const nameable = mapped === "emailNotConfirmed" || mapped === "emailRateLimited";
    return { error: nameable ? mapped : "invalidCredentials" };
  }
  redirect("/");
}
```

Note the mock branch already resolved `email` above, so `getUserByEmail(email)` works whether the user typed a username or an email.

- [ ] **Step 4: Rewrite `signUpWithPassword`**

Replace its body (keep the `restart` intent guard at the top):

```ts
export async function signUpWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (formData.get("intent") === "restart") return {};

  const username = String(formData.get("username") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm") || "");

  const invalid = validateSignUpInput({ username, email, password, confirm });
  if (invalid) return { error: invalid };

  // Availability check needs the database, so it runs here rather than in the
  // pure validator — and before signUp, so a rejected submission never leaves
  // a half-made auth user behind.
  const normalized = normalizeUsername(username)!; // validated non-null above
  if (await getDb().getUserByUsername(normalized)) {
    return { error: "usernameUnavailable" };
  }

  if (usingMockDb()) {
    const db = getDb();
    const existing = await db.getUserByEmail(email);
    const user =
      existing ??
      (await db.ensureUser({ id: crypto.randomUUID(), email, username: normalized }));
    setMockSession(user.id);
    redirect("/");
  }

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${APP_URL}/auth/callback`,
      data: { username: normalized },
    },
  });
  if (error) return { error: mapAuthError(error) };
  if (!data.session) return { pendingConfirmation: true, email };
  redirect("/");
}
```

Add `normalizeUsername` to the imports from `./errors`? No — import it from the account module:

```ts
import { normalizeUsername } from "@/lib/account/username";
```

- [ ] **Step 5: Re-validate the username in `getSession`**

In `src/lib/auth/session.ts`, add the import and update the live-mode provisioning:

```ts
import { normalizeUsername, isReservedUsername } from "@/lib/account/username";
```

```ts
  if (!user?.email) return null;
  // user_metadata is user-controlled, so re-validate on the way into our table
  // (a client could write username: "admin" through the JS API).
  const claimed = normalizeUsername(user.user_metadata?.username);
  const username = claimed && !isReservedUsername(claimed) ? claimed : null;
  return db.ensureUser({ id: user.id, email: user.email, username });
```

- [ ] **Step 6: Run the tests and the build**

Run: `npx vitest run src/lib/auth/actions.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/auth/actions.ts src/lib/auth/session.ts src/lib/auth/actions.test.ts
git commit -m "feat(auth): resolve username-or-email on sign-in; plumb username on sign-up"
```

---

### Task 6: Sign-up/sign-in form and auth copy

Render the new fields, key the inner form by mode so a stale error can't survive the toggle, and add the dictionary keys.

**Files:**
- Modify: `src/components/auth/password-form.tsx`
- Modify: `src/i18n/dictionaries/en.ts` (the `auth` block)
- Modify: `src/i18n/dictionaries/ar.ts` (the `auth` block)

**Interfaces:**
- Consumes: `signInWithPassword`/`signUpWithPassword` field contract (Task 5); `authErrorText` (unchanged).
- Produces: no exports beyond the existing `PasswordForm`.

- [ ] **Step 1: Add the English copy**

In `src/i18n/dictionaries/en.ts`, add to the `auth` object (anywhere inside it):

```ts
    identifierLabel: "Username or email",
    identifierPlaceholder: "you@example.com or your username",
    usernameLabel: "Username",
    usernamePlaceholder: "your_username",
    usernameHint: "3–30 characters — letters, numbers and underscores.",
    confirmPasswordLabel: "Confirm password",
    usernameInvalid:
      "Choose a username of 3–30 characters, using only letters, numbers and underscores.",
    usernameUnavailable: "That username isn't available. Try another.",
    passwordMismatch: "Those passwords don't match.",
```

- [ ] **Step 2: Add the Arabic copy**

In `src/i18n/dictionaries/ar.ts`, add to the `auth` object the same keys (usernames stay ASCII; the hint describes the Latin charset):

```ts
    identifierLabel: "اسم المستخدم أو البريد الإلكتروني",
    identifierPlaceholder: "you@example.com أو اسم المستخدم",
    usernameLabel: "اسم المستخدم",
    usernamePlaceholder: "your_username",
    usernameHint: "من 3 إلى 30 حرفًا — أحرف وأرقام لاتينية وشرطة سفلية.",
    confirmPasswordLabel: "تأكيد كلمة المرور",
    usernameInvalid:
      "اختر اسم مستخدم من 3 إلى 30 حرفًا باستخدام الأحرف والأرقام والشرطة السفلية فقط.",
    usernameUnavailable: "اسم المستخدم هذا غير متاح. جرّب اسمًا آخر.",
    passwordMismatch: "كلمتا المرور غير متطابقتين.",
```

- [ ] **Step 3: Rewrite the form with a mode-keyed inner component**

Replace `src/components/auth/password-form.tsx`:

```tsx
"use client";

import { useFormState } from "react-dom";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import {
  signInWithPassword,
  signUpWithPassword,
  type AuthState,
} from "@/lib/auth/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "./submit-button";
import { AuthError, authErrorText } from "./auth-error";

type Mode = "signin" | "signup";

/** Email/username + password, with an inline toggle to sign-up. */
export function PasswordForm() {
  const [mode, setMode] = useState<Mode>("signin");
  // Keyed by mode: switching remounts the inner form, so useFormState resets
  // and an error raised in one mode can't render over the other's fields.
  return (
    <PasswordFormInner
      key={mode}
      mode={mode}
      onToggle={() => setMode(mode === "signin" ? "signup" : "signin")}
    />
  );
}

function PasswordFormInner({ mode, onToggle }: { mode: Mode; onToggle: () => void }) {
  const { dict } = useI18n();
  const t = dict.auth;
  const action = mode === "signin" ? signInWithPassword : signUpWithPassword;
  const [state, formAction] = useFormState<AuthState, FormData>(action, {});
  const errorText = authErrorText(t, state.error);

  if (state.pendingConfirmation && state.email) {
    return (
      <form action={formAction} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{interpolate(t.confirmEmailSent, { email: state.email })}</span>
        </div>
        <div className="flex justify-center">
          <SubmitButton
            label={t.useDifferentEmail}
            name="intent"
            value="restart"
            variant="link"
            spinner={false}
          />
        </div>
      </form>
    );
  }

  return (
    <>
      <form action={formAction} className="space-y-4">
        {mode === "signup" && (
          <div className="space-y-2">
            <Label htmlFor="username">{t.usernameLabel}</Label>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              placeholder={t.usernamePlaceholder}
              dir="ltr"
              required
            />
            <p className="text-xs text-muted-foreground">{t.usernameHint}</p>
          </div>
        )}

        {mode === "signin" ? (
          <div className="space-y-2">
            <Label htmlFor="identifier">{t.identifierLabel}</Label>
            <Input
              id="identifier"
              name="identifier"
              autoComplete="username"
              placeholder={t.identifierPlaceholder}
              dir="ltr"
              required
            />
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="email">{t.emailLabel}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder={t.emailPlaceholder}
              dir="ltr"
              required
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="password">{t.passwordLabel}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            placeholder="••••••••"
            dir="ltr"
            required
          />
        </div>

        {mode === "signup" && (
          <div className="space-y-2">
            <Label htmlFor="confirm">{t.confirmPasswordLabel}</Label>
            <Input
              id="confirm"
              name="confirm"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              dir="ltr"
              required
            />
          </div>
        )}

        {errorText && <AuthError message={errorText} />}

        <SubmitButton label={mode === "signin" ? t.signIn : t.createAccount} />
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {mode === "signin" ? t.noAccount : t.haveAccount}{" "}
        <button
          type="button"
          className="font-medium text-foreground underline-offset-4 hover:underline"
          onClick={onToggle}
        >
          {mode === "signin" ? t.createAccount : t.signIn}
        </button>
      </p>
    </>
  );
}
```

- [ ] **Step 4: Build check**

Run: `npx tsc --noEmit`
Expected: PASS. A missing `ar` key is a compile error here — add it if so.

- [ ] **Step 5: Browser-verify in mock mode**

Start the dev server (`preview_start`) with no Supabase keys. On `/login`:
- Toggle to "Create account": confirm four fields (username, email, password, confirm) and the username hint show.
- Submit with `username` `ab` → "Choose a username of 3–30 characters…".
- Submit with mismatched passwords → "Those passwords don't match."
- Submit a valid new account (username `tester`) → lands signed-in on `/`.
- Sign out, sign in with `tester` (username) and with the seeded `demo` → both reach `/`.
- Toggle sign-up → sign-in after triggering an error: confirm the error does **not** persist across the toggle.
- Repeat the toggle check in Arabic (`ar`) and in dark theme.

Capture a screenshot of the sign-up form for the handoff.

- [ ] **Step 6: Commit**

```bash
git add src/components/auth/password-form.tsx src/i18n/dictionaries/en.ts src/i18n/dictionaries/ar.ts
git commit -m "feat(auth): username + confirm fields; mode-keyed form clears stale errors"
```

---

# Stage 2 — `/profile` becomes an account page

### Task 7: Account validators — password change and delete confirmation

Pure, unit-tested. The format checks the account actions run before any network call.

**Files:**
- Create: `src/lib/account/validate.ts`
- Test: `src/lib/account/validate.test.ts`

**Interfaces:**
- Consumes: `PASSWORD_MIN_LENGTH` from `@/lib/auth/errors`.
- Produces:
  - `type PasswordChangeError = "passwordTooShort" | "passwordMismatch" | "passwordUnchanged"`
  - `validatePasswordChange(input: { current: string; next: string; confirm: string }): PasswordChangeError | null`
  - `matchesDeleteConfirmation(typed: string, email: string): boolean`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/account/validate.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/errors";
import { validatePasswordChange, matchesDeleteConfirmation } from "@/lib/account/validate";

describe("validatePasswordChange", () => {
  const base = { current: "oldpass", next: "newpass1", confirm: "newpass1" };

  it("accepts a valid change", () => {
    expect(validatePasswordChange(base)).toBeNull();
  });

  it("rejects a too-short new password", () => {
    const pw = "x".repeat(PASSWORD_MIN_LENGTH - 1);
    expect(validatePasswordChange({ ...base, next: pw, confirm: pw })).toBe("passwordTooShort");
  });

  it("rejects mismatched confirmation", () => {
    expect(validatePasswordChange({ ...base, confirm: "different" })).toBe("passwordMismatch");
  });

  it("rejects an unchanged password", () => {
    expect(validatePasswordChange({ current: "samepass", next: "samepass", confirm: "samepass" })).toBe(
      "passwordUnchanged",
    );
  });

  it("checks length before equality-to-current", () => {
    // A short password equal to the current one reports short, not unchanged.
    expect(validatePasswordChange({ current: "abc", next: "abc", confirm: "abc" })).toBe(
      "passwordTooShort",
    );
  });
});

describe("matchesDeleteConfirmation", () => {
  it("matches case- and whitespace-insensitively", () => {
    expect(matchesDeleteConfirmation("  Sara@Example.com ", "sara@example.com")).toBe(true);
  });

  it("rejects a different address", () => {
    expect(matchesDeleteConfirmation("someone@else.com", "sara@example.com")).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/account/validate.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `src/lib/account/validate.ts`:

```ts
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/errors";

export type PasswordChangeError =
  | "passwordTooShort"
  | "passwordMismatch"
  | "passwordUnchanged";

/**
 * Format checks for a password change, run before the re-auth network call.
 * "Wrong current password" is not here — that verdict comes from Supabase
 * re-authentication in the action, not from anything we can check purely.
 */
export function validatePasswordChange(input: {
  current: string;
  next: string;
  confirm: string;
}): PasswordChangeError | null {
  if (input.next.length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  if (input.next !== input.confirm) return "passwordMismatch";
  if (input.next === input.current) return "passwordUnchanged";
  return null;
}

/** The delete guard: typed confirmation must equal the account email. */
export function matchesDeleteConfirmation(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase();
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/lib/account/validate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/account/validate.ts src/lib/account/validate.test.ts
git commit -m "feat(account): pure validators for password change and delete confirmation"
```

---

### Task 8: Invoices — `formatInvoiceAmount` (TDD) and `listInvoices`

The amount formatter is pure and tested, including zero-decimal currencies. `listInvoices` maps Stripe's type to our own and is defended against a Stripe outage.

**Files:**
- Create: `src/lib/billing/invoices.ts`
- Test: `src/lib/billing/invoices.test.ts`

**Interfaces:**
- Consumes: `getStripe` (`@/lib/stripe`), `usingMockDb` (`@/lib/db`), `AppUser`.
- Produces:
  - `interface Invoice { id: string; number: string | null; created: string; amountPaid: number; currency: string; status: string | null; hostedUrl: string | null; pdfUrl: string | null }`
  - `formatInvoiceAmount(minor: number, currency: string, locale: string): string`
  - `listInvoices(user: AppUser): Promise<Invoice[]>`

- [ ] **Step 1: Write the failing tests (formatter only)**

Create `src/lib/billing/invoices.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { formatInvoiceAmount } from "@/lib/billing/invoices";

describe("formatInvoiceAmount", () => {
  it("divides normal currencies by 100", () => {
    // Non-breaking space between symbol and digits varies by runtime; assert digits.
    expect(formatInvoiceAmount(1099, "usd", "en")).toMatch(/10\.99/);
    expect(formatInvoiceAmount(1099, "usd", "en")).toMatch(/\$/);
  });

  it("does not divide zero-decimal currencies", () => {
    // ¥1000 is 1000 yen, not 10. Dividing would show a hundredth of the charge.
    expect(formatInvoiceAmount(1000, "jpy", "en")).toMatch(/1,000/);
    expect(formatInvoiceAmount(50000, "krw", "en")).toMatch(/50,000/);
  });

  it("falls back to a plain string for an unknown currency code", () => {
    expect(formatInvoiceAmount(500, "zzz", "en")).toContain("ZZZ");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/billing/invoices.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `src/lib/billing/invoices.ts`:

```ts
import type { AppUser } from "@/lib/types";
import { usingMockDb } from "@/lib/db";
import { getStripe } from "@/lib/stripe";

export interface Invoice {
  id: string;
  number: string | null;
  created: string; // ISO
  amountPaid: number; // minor units, as Stripe reports them
  currency: string;
  status: string | null;
  hostedUrl: string | null;
  pdfUrl: string | null;
}

// Stripe's zero-decimal currencies: the minor unit IS the unit, so dividing by
// 100 would render a hundredth of the real charge.
const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg",
  "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);

/** Format a Stripe minor-unit amount as localized currency. Pure. */
export function formatInvoiceAmount(
  minor: number,
  currency: string,
  locale: string,
): string {
  const zero = ZERO_DECIMAL.has(currency.toLowerCase());
  const value = zero ? minor : minor / 100;
  try {
    return new Intl.NumberFormat(locale === "ar" ? "ar" : "en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(value);
  } catch {
    // Unknown currency code -> Intl throws; a plain string still informs.
    return `${value} ${currency.toUpperCase()}`;
  }
}

/**
 * The account's most recent invoices, mapped to our own type so the card has no
 * Stripe import. Empty in mock mode or without a customer id, and wrapped so a
 * Stripe outage renders an empty state instead of 500-ing the account page.
 */
export async function listInvoices(user: AppUser): Promise<Invoice[]> {
  if (usingMockDb() || !user.stripe_customer_id) return [];
  try {
    const stripe = getStripe();
    const res = await stripe.invoices.list({
      customer: user.stripe_customer_id,
      limit: 12,
    });
    return res.data.map((inv) => ({
      id: inv.id,
      number: inv.number ?? null,
      created: new Date(inv.created * 1000).toISOString(),
      amountPaid: inv.amount_paid,
      currency: inv.currency,
      status: inv.status ?? null,
      hostedUrl: inv.hosted_invoice_url ?? null,
      pdfUrl: inv.invoice_pdf ?? null,
    }));
  } catch {
    return [];
  }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/lib/billing/invoices.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/billing/invoices.ts src/lib/billing/invoices.test.ts
git commit -m "feat(billing): invoice listing and zero-decimal-safe amount formatting"
```

---

### Task 9: Account actions — save username, change password, delete account

Typed-state server actions for the three input-bearing account forms. Mock branches keep the surface usable without Supabase; live paths use re-auth and the admin client.

**Files:**
- Create: `src/lib/account/actions.ts`
- Modify: `src/lib/auth/session.ts` (add `getAuthProviders`)

**Interfaces:**
- Consumes: `requireSession` (`@/lib/auth/session`), `getDb`/`usingMockDb`, `normalizeUsername`/`isReservedUsername`, `validatePasswordChange`/`matchesDeleteConfirmation`, `createSupabaseServerClient`, `createSupabaseAdminClient`, `cancelSubscription` (Task 10), `MOCK_SESSION_COOKIE`.
- Produces:
  - `interface UsernameState { error?: "usernameInvalid" | "usernameUnavailable"; saved?: boolean }`
  - `interface PasswordState { error?: PasswordChangeError | "wrongCurrentPassword" | "notAvailable"; saved?: boolean }`
  - `interface DeleteState { error?: "confirmMismatch" | "cannotDeleteAdmin" | "failed" }`
  - `saveUsername(prev, formData): Promise<UsernameState>`
  - `changePassword(prev, formData): Promise<PasswordState>`
  - `deleteAccount(prev, formData): Promise<DeleteState>` (redirects on success)
  - `getAuthProviders(): Promise<string[]>` on `session.ts`

- [ ] **Step 1: Add `getAuthProviders` to `session.ts`**

In `src/lib/auth/session.ts`:

```ts
/**
 * The auth providers on the current identity (e.g. ["email"], ["google"]).
 * Mock mode has password login, so it reports ["email"]. Used to decide whether
 * the password card can offer a change — a Google-only account has no password.
 */
export async function getAuthProviders(): Promise<string[]> {
  if (usingMockDb()) return ["email"];
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return (user?.app_metadata?.providers as string[] | undefined) ?? [];
}
```

- [ ] **Step 2: Write the account actions**

Create `src/lib/account/actions.ts`:

```ts
"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession, MOCK_SESSION_COOKIE } from "@/lib/auth/session";
import { getDb, usingMockDb } from "@/lib/db";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeUsername, isReservedUsername } from "@/lib/account/username";
import {
  validatePasswordChange,
  matchesDeleteConfirmation,
  type PasswordChangeError,
} from "@/lib/account/validate";
import { cancelSubscription } from "@/lib/billing/actions";

export interface UsernameState {
  error?: "usernameInvalid" | "usernameUnavailable";
  saved?: boolean;
}
export interface PasswordState {
  error?: PasswordChangeError | "wrongCurrentPassword" | "notAvailable";
  saved?: boolean;
}
export interface DeleteState {
  error?: "confirmMismatch" | "cannotDeleteAdmin" | "failed";
}

/** Set or change the current user's username. */
export async function saveUsername(
  _prev: UsernameState,
  formData: FormData,
): Promise<UsernameState> {
  const user = await requireSession();
  const normalized = normalizeUsername(formData.get("username"));
  if (normalized === null) return { error: "usernameInvalid" };
  if (isReservedUsername(normalized)) return { error: "usernameUnavailable" };

  const result = await getDb().setUsername(user.id, normalized);
  if (!result.ok) return { error: "usernameUnavailable" };

  revalidatePath("/profile");
  revalidatePath("/");
  return { saved: true };
}

/** Change password, re-authenticating with the current one first. */
export async function changePassword(
  _prev: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  const user = await requireSession();
  if (usingMockDb()) return { error: "notAvailable" };

  const current = String(formData.get("current") || "");
  const next = String(formData.get("next") || "");
  const confirm = String(formData.get("confirm") || "");

  const invalid = validatePasswordChange({ current, next, confirm });
  if (invalid) return { error: invalid };

  // Verify the current password against a throwaway client so the live session
  // cookie is not rotated by the check. updateUser({ password }) does NOT
  // require the old password, so without this a stolen cookie could lock the
  // owner out.
  const { createClient } = await import("@supabase/supabase-js");
  const probe = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: reauthError } = await probe.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (reauthError) return { error: "wrongCurrentPassword" };

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: "wrongCurrentPassword" };

  return { saved: true };
}

/** Close the account. Cancels billing first, then deletes the identity. */
export async function deleteAccount(
  _prev: DeleteState,
  formData: FormData,
): Promise<DeleteState> {
  const user = await requireSession();
  if (user.role === "superadmin") return { error: "cannotDeleteAdmin" };

  const typed = String(formData.get("confirm") || "");
  if (!matchesDeleteConfirmation(typed, user.email)) {
    return { error: "confirmMismatch" };
  }

  // Cancel Stripe FIRST. Deleting the user and then failing to cancel would
  // leave a subscription billing a customer who no longer has an account.
  if (!usingMockDb() && user.stripe_subscription_id) {
    try {
      await cancelSubscription();
    } catch {
      return { error: "failed" };
    }
  }

  if (usingMockDb()) {
    await getDb().deleteUser(user.id);
    cookies().delete(MOCK_SESSION_COOKIE);
  } else {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return { error: "failed" };
    await createSupabaseServerClient().auth.signOut();
  }

  redirect("/login");
}
```

Note: `cancelSubscription` is defined in Task 10. If executing strictly in order, land Task 10 before this compiles — or stub the import and wire it when Task 10 lands. The plan orders Task 10 immediately after; a subagent should implement Task 10 first if it prefers a clean build here. (The two are the "billing + account teardown" pair.)

- [ ] **Step 3: Build check**

Run: `npx tsc --noEmit`
Expected: PASS once Task 10 has landed (for the `cancelSubscription` import).

- [ ] **Step 4: Commit**

```bash
git add src/lib/account/actions.ts src/lib/auth/session.ts
git commit -m "feat(account): save-username, change-password (re-auth), delete-account actions"
```

---

### Task 10: Billing actions and webhook — cancel, resume, subscription events

Adds in-app cancel/resume and teaches the webhook the three subscription lifecycle events, with one shared user-resolution helper.

**Files:**
- Modify: `src/lib/billing/actions.ts` (add `cancelSubscription`, `resumeSubscription`)
- Modify: `src/app/api/stripe/webhook/route.ts`

**Interfaces:**
- Consumes: `requireSession`, `getDb`/`usingMockDb`, `getStripe`, `isStripeConfigured`, `revalidatePath`.
- Produces: `cancelSubscription(): Promise<void>`, `resumeSubscription(): Promise<void>`.

- [ ] **Step 1: Add cancel/resume to billing actions**

In `src/lib/billing/actions.ts`, add `import { revalidatePath } from "next/cache";` at the top, then append:

```ts
/**
 * Schedule cancellation at period end (access runs to the end of the paid
 * period). Writes our columns immediately so the page is correct before the
 * webhook lands. Mock mode has no period, so it drops Pro now.
 */
export async function cancelSubscription(): Promise<void> {
  const user = await requireSession();

  if (usingMockDb() || !isStripeConfigured() || !user.stripe_subscription_id) {
    await getDb().updateUser(user.id, {
      is_pro: false,
      subscription_status: "canceled",
      cancel_at_period_end: false,
      current_period_end: null,
      stripe_subscription_id: null,
    });
    revalidatePath("/profile");
    return;
  }

  const stripe = getStripe();
  const sub = await stripe.subscriptions.update(user.stripe_subscription_id, {
    cancel_at_period_end: true,
  });
  await getDb().updateUser(user.id, {
    subscription_status: sub.status,
    cancel_at_period_end: true,
    current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
  });
  revalidatePath("/profile");
}

/** Undo a scheduled cancellation. Mock mode re-grants Pro immediately. */
export async function resumeSubscription(): Promise<void> {
  const user = await requireSession();

  if (usingMockDb() || !isStripeConfigured() || !user.stripe_subscription_id) {
    await getDb().updateUser(user.id, {
      is_pro: true,
      subscription_status: "active",
      cancel_at_period_end: false,
    });
    revalidatePath("/profile");
    return;
  }

  const stripe = getStripe();
  const sub = await stripe.subscriptions.update(user.stripe_subscription_id, {
    cancel_at_period_end: false,
  });
  await getDb().updateUser(user.id, {
    subscription_status: sub.status,
    cancel_at_period_end: false,
    current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
  });
  revalidatePath("/profile");
}
```

Add `usingMockDb` to the existing `@/lib/db` import (currently `import { getDb } from "@/lib/db";`):

```ts
import { getDb, usingMockDb } from "@/lib/db";
```

- [ ] **Step 2: Extend the webhook with a shared resolver and two events**

In `src/app/api/stripe/webhook/route.ts`, add a resolver above `POST` (after `idOf`):

```ts
import type { AppUser } from "@/lib/types";
import type { Database } from "@/lib/db";

/** Find the user a subscription belongs to: metadata userId, else customer. */
async function resolveSubscriptionUser(
  db: Database,
  sub: Stripe.Subscription,
): Promise<AppUser | null> {
  if (sub.metadata?.userId) {
    const byId = await db.getUserById(sub.metadata.userId);
    if (byId) return byId;
  }
  const customerId = idOf(sub.customer);
  return customerId ? db.getUserByStripeCustomerId(customerId) : null;
}
```

Replace the `customer.subscription.deleted` case and add the two new cases so all three share the resolver:

```ts
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const target = await resolveSubscriptionUser(db, sub);
      if (target) {
        await db.updateUser(target.id, {
          // past_due stays Pro: Stripe retries on its own dunning schedule, and
          // dropping access on the first decline would cut a paying customer.
          is_pro:
            sub.status === "active" ||
            sub.status === "trialing" ||
            sub.status === "past_due",
          subscription_status: sub.status,
          cancel_at_period_end: sub.cancel_at_period_end,
          current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
          stripe_subscription_id: sub.id,
        });
      }
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      const target = await resolveSubscriptionUser(db, sub);
      if (target) {
        await db.updateUser(target.id, {
          is_pro: false,
          subscription_status: sub.status,
          cancel_at_period_end: false,
          current_period_end: null,
          stripe_subscription_id: null,
        });
      }
      break;
    }
```

- [ ] **Step 3: Build and run the suite**

Run: `npx tsc --noEmit && npx vitest run`
Expected: PASS. (Live cancel/resume/webhook are not unit-tested — verified against Stripe test mode; see the operational checklist.)

- [ ] **Step 4: Commit**

```bash
git add src/lib/billing/actions.ts src/app/api/stripe/webhook/route.ts
git commit -m "feat(billing): in-app cancel/resume; webhook subscription created/updated/deleted"
```

---

### Task 11: The account page — server component and six cards

Replace the read-only page with a composing server component and one file per card, plus a `keyof`-bound error helper and the `profile.*` copy. Verified end-to-end in mock mode.

**Files:**
- Modify: `src/app/(app)/profile/page.tsx`
- Create: `src/app/(app)/profile/problem-text.ts`
- Create: `src/app/(app)/profile/profile-card.tsx`
- Create: `src/app/(app)/profile/password-card.tsx`
- Create: `src/app/(app)/profile/plan-card.tsx`
- Create: `src/app/(app)/profile/invoices-card.tsx`
- Create: `src/app/(app)/profile/danger-card.tsx`
- Modify: `src/i18n/dictionaries/en.ts` (extend `profile`)
- Modify: `src/i18n/dictionaries/ar.ts` (extend `profile`)

**Interfaces:**
- Consumes: `getSession`/`getAuthProviders`, `listInvoices`/`formatInvoiceAmount`, `saveUsername`/`changePassword`/`deleteAccount`, `startCheckout`/`openBillingPortal`/`cancelSubscription`/`resumeSubscription`, `usingMockDb`, `isUnlimited`, `formatDate`, `PRO_PRICE_DISPLAY`.
- Produces: the page and cards; `problemText<K extends keyof ProfileErrors>(errors, code)`.

- [ ] **Step 1: Add the `profile` copy (English)**

In `src/i18n/dictionaries/en.ts`, extend the `profile` object. Keep the existing keys and add:

```ts
    // account page
    accountEmail: "Email",
    emailReadOnly: "Your email can't be changed here.",
    username: "Username",
    usernamePlaceholder: "your_username",
    setUsernamePrompt: "Pick a username so you can sign in without typing your email.",
    save: "Save",
    saved: "Saved.",
    // password card
    password: "Password",
    currentPassword: "Current password",
    newPassword: "New password",
    confirmNewPassword: "Confirm new password",
    changePassword: "Change password",
    passwordChanged: "Password changed.",
    passwordDemoNotice: "Password changes aren't available in demo mode.",
    passwordGoogleNotice: "You sign in with Google, so there's no password to change.",
    // plan card
    renewsOn: "Renews {date}",
    proUntil: "Pro until {date}",
    cancelPlan: "Cancel plan",
    resumePlan: "Resume plan",
    managePaymentMethod: "Manage payment method",
    paymentProblem: "There's a problem with your last payment. Update your card to keep Pro.",
    // billing
    billing: "Billing history",
    noInvoices: "No invoices yet.",
    invoiceDownload: "View",
    // danger zone
    danger: "Delete account",
    dangerBody: "This permanently deletes your account, scans and subscription. This can't be undone.",
    dangerConfirmLabel: "Type your email to confirm",
    deleteAccount: "Delete my account",
    errors: {
      usernameInvalid:
        "Choose a username of 3–30 characters, using only letters, numbers and underscores.",
      usernameUnavailable: "That username isn't available. Try another.",
      passwordTooShort: "Password must be at least 6 characters.",
      passwordMismatch: "Those passwords don't match.",
      passwordUnchanged: "That's already your password.",
      wrongCurrentPassword: "Your current password is incorrect.",
      notAvailable: "Not available in demo mode.",
      confirmMismatch: "That doesn't match your email.",
      cannotDeleteAdmin: "The admin account can't be deleted here.",
      failed: "Something went wrong. Please try again.",
    },
```

- [ ] **Step 2: Add the `profile` copy (Arabic)**

In `src/i18n/dictionaries/ar.ts`, add the same keys to `profile` with Arabic values and the identical `errors` sub-object shape. (Match the shape exactly — tsc enforces it.)

```ts
    accountEmail: "البريد الإلكتروني",
    emailReadOnly: "لا يمكن تغيير بريدك الإلكتروني من هنا.",
    username: "اسم المستخدم",
    usernamePlaceholder: "your_username",
    setUsernamePrompt: "اختر اسم مستخدم لتتمكن من تسجيل الدخول دون كتابة بريدك الإلكتروني.",
    save: "حفظ",
    saved: "تم الحفظ.",
    password: "كلمة المرور",
    currentPassword: "كلمة المرور الحالية",
    newPassword: "كلمة المرور الجديدة",
    confirmNewPassword: "تأكيد كلمة المرور الجديدة",
    changePassword: "تغيير كلمة المرور",
    passwordChanged: "تم تغيير كلمة المرور.",
    passwordDemoNotice: "تغيير كلمة المرور غير متاح في الوضع التجريبي.",
    passwordGoogleNotice: "تسجّل الدخول عبر Google، لذا لا توجد كلمة مرور لتغييرها.",
    renewsOn: "يتجدد في {date}",
    proUntil: "Pro حتى {date}",
    cancelPlan: "إلغاء الخطة",
    resumePlan: "استئناف الخطة",
    managePaymentMethod: "إدارة طريقة الدفع",
    paymentProblem: "هناك مشكلة في دفعتك الأخيرة. حدّث بطاقتك للحفاظ على Pro.",
    billing: "سجل الفوترة",
    noInvoices: "لا توجد فواتير بعد.",
    invoiceDownload: "عرض",
    danger: "حذف الحساب",
    dangerBody: "سيؤدي هذا إلى حذف حسابك وفحوصاتك واشتراكك نهائيًا. لا يمكن التراجع عن ذلك.",
    dangerConfirmLabel: "اكتب بريدك الإلكتروني للتأكيد",
    deleteAccount: "حذف حسابي",
    errors: {
      usernameInvalid:
        "اختر اسم مستخدم من 3 إلى 30 حرفًا باستخدام الأحرف والأرقام والشرطة السفلية فقط.",
      usernameUnavailable: "اسم المستخدم هذا غير متاح. جرّب اسمًا آخر.",
      passwordTooShort: "يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.",
      passwordMismatch: "كلمتا المرور غير متطابقتين.",
      passwordUnchanged: "هذه كلمة مرورك الحالية بالفعل.",
      wrongCurrentPassword: "كلمة المرور الحالية غير صحيحة.",
      notAvailable: "غير متاح في الوضع التجريبي.",
      confirmMismatch: "هذا لا يطابق بريدك الإلكتروني.",
      cannotDeleteAdmin: "لا يمكن حذف حساب المشرف من هنا.",
      failed: "حدث خطأ ما. يرجى المحاولة مرة أخرى.",
    },
```

- [ ] **Step 3: The error helper**

Create `src/app/(app)/profile/problem-text.ts`:

```ts
import type { Dictionary } from "@/i18n";

type ProfileErrors = Dictionary["profile"]["errors"];

/**
 * Dictionary text for a profile action error code. The `K extends keyof
 * ProfileErrors` bound makes tsc reject a new action code with no translation
 * instead of rendering "undefined". Read state with `state?.error` — useFormState
 * hands back undefined when an action response never lands.
 */
export function problemText<K extends keyof ProfileErrors>(
  errors: ProfileErrors,
  code: K | undefined,
): string | null {
  return code ? errors[code] : null;
}
```

- [ ] **Step 4: The profile (username) card**

Create `src/app/(app)/profile/profile-card.tsx`:

```tsx
"use client";

import { useFormState } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { saveUsername, type UsernameState } from "@/lib/account/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { problemText } from "./problem-text";

export function ProfileCard({
  username,
  email,
}: {
  username: string | null;
  email: string;
}) {
  const t = useI18n().dict.profile;
  const [state, formAction] = useFormState<UsernameState, FormData>(saveUsername, {});
  const error = problemText(t.errors, state?.error);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.username}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!username && (
          <p className="text-sm text-muted-foreground">{t.setUsernamePrompt}</p>
        )}
        <form action={formAction} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="username">{t.username}</Label>
            <Input
              id="username"
              name="username"
              dir="ltr"
              defaultValue={username ?? ""}
              placeholder={t.usernamePlaceholder}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>{t.accountEmail}</Label>
            <Input value={email} dir="ltr" disabled readOnly />
            <p className="text-xs text-muted-foreground">{t.emailReadOnly}</p>
          </div>
          {error && (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
          {state?.saved && (
            <p className="flex items-center gap-2 text-sm text-[hsl(var(--risk-low))]">
              <Check className="h-4 w-4 shrink-0" />
              {t.saved}
            </p>
          )}
          <PendingButton label={t.save} />
        </form>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 5: The password card**

Create `src/app/(app)/profile/password-card.tsx`:

```tsx
"use client";

import { useFormState } from "react-dom";
import { AlertCircle, Check } from "lucide-react";
import { changePassword, type PasswordState } from "@/lib/account/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { problemText } from "./problem-text";

export function PasswordCard({
  isMock,
  canChangePassword,
}: {
  isMock: boolean;
  canChangePassword: boolean;
}) {
  const t = useI18n().dict.profile;
  const [state, formAction] = useFormState<PasswordState, FormData>(changePassword, {});
  const error = problemText(t.errors, state?.error);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.password}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isMock ? (
          <p className="text-sm text-muted-foreground">{t.passwordDemoNotice}</p>
        ) : !canChangePassword ? (
          <p className="text-sm text-muted-foreground">{t.passwordGoogleNotice}</p>
        ) : (
          <form action={formAction} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="current">{t.currentPassword}</Label>
              <Input id="current" name="current" type="password" autoComplete="current-password" dir="ltr" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="next">{t.newPassword}</Label>
              <Input id="next" name="next" type="password" autoComplete="new-password" dir="ltr" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">{t.confirmNewPassword}</Label>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" dir="ltr" required />
            </div>
            {error && (
              <p className="flex items-center gap-2 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </p>
            )}
            {state?.saved && (
              <p className="flex items-center gap-2 text-sm text-[hsl(var(--risk-low))]">
                <Check className="h-4 w-4 shrink-0" />
                {t.passwordChanged}
              </p>
            )}
            <PendingButton label={t.changePassword} />
          </form>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 6: The plan card**

Create `src/app/(app)/profile/plan-card.tsx`. Branch order is load-bearing — first match wins:

```tsx
import { Crown } from "lucide-react";
import type { AppUser } from "@/lib/types";
import type { Dictionary } from "@/i18n";
import { interpolate } from "@/i18n";
import { isUnlimited } from "@/lib/auth/roles";
import { formatDate } from "@/lib/utils";
import { PRO_PRICE_DISPLAY } from "@/lib/env";
import {
  startCheckout,
  openBillingPortal,
  cancelSubscription,
  resumeSubscription,
} from "@/lib/billing/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";

export function PlanCard({
  user,
  dict,
  locale,
}: {
  user: AppUser;
  dict: Dictionary["profile"];
  locale: string;
}) {
  const t = dict;
  const isSuperadmin = user.role === "superadmin";
  const renews = user.current_period_end
    ? formatDate(user.current_period_end, locale)
    : "";

  // Order matters: past_due is still Pro and must not fall to the upgrade offer.
  let body: React.ReactNode;
  if (isSuperadmin || isUnlimited(user) === false ? false : isSuperadmin) {
    body = null; // placeholder, replaced below
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Crown className="h-5 w-5 text-primary" />
          {t.plan ?? "Plan"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isSuperadmin ? (
          <p className="text-sm text-muted-foreground">{t.unlimited}</p>
        ) : user.subscription_status === "past_due" ? (
          <>
            <p className="text-sm text-destructive">{t.paymentProblem}</p>
            <form action={openBillingPortal}>
              <PendingButton label={t.managePaymentMethod} variant="outline" />
            </form>
          </>
        ) : user.is_pro && user.cancel_at_period_end ? (
          <>
            <p className="text-sm text-muted-foreground">
              {renews ? interpolate(t.proUntil, { date: renews }) : t.pro}
            </p>
            <form action={resumeSubscription}>
              <PendingButton label={t.resumePlan} />
            </form>
          </>
        ) : user.is_pro ? (
          <>
            <p className="text-sm text-muted-foreground">
              {renews ? interpolate(t.renewsOn, { date: renews }) : t.proActive}
            </p>
            <div className="flex flex-wrap gap-2">
              <form action={cancelSubscription}>
                <PendingButton label={t.cancelPlan} variant="outline" />
              </form>
              <form action={openBillingPortal}>
                <PendingButton label={t.managePaymentMethod} variant="ghost" />
              </form>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm">
              <span className="text-2xl font-semibold text-foreground">
                {PRO_PRICE_DISPLAY}
              </span>{" "}
              <span className="text-muted-foreground">{t.pro}</span>
            </p>
            <form action={startCheckout}>
              <PendingButton label={t.upgrade} />
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
```

Note: delete the dead `body`/`isUnlimited` placeholder block above the `return` when implementing — it is left out here intentionally. The card must not import server-only session helpers; it receives everything as props. (`isUnlimited` import may be dropped; the branch uses `user.role`/`user.is_pro` directly.)

- [ ] **Step 7: The invoices card**

Create `src/app/(app)/profile/invoices-card.tsx`:

```tsx
import type { Invoice } from "@/lib/billing/invoices";
import { formatInvoiceAmount } from "@/lib/billing/invoices";
import type { Dictionary } from "@/i18n";
import { formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function InvoicesCard({
  invoices,
  dict,
  locale,
}: {
  invoices: Invoice[];
  dict: Dictionary["profile"];
  locale: string;
}) {
  const t = dict;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.billing}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {invoices.length === 0 ? (
          <p className="px-6 py-4 text-sm text-muted-foreground">{t.noInvoices}</p>
        ) : (
          <ul className="divide-y divide-border">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between px-6 py-3 text-sm">
                <span className="text-muted-foreground">{formatDate(inv.created, locale)}</span>
                <span className="font-medium tabular-nums">
                  {formatInvoiceAmount(inv.amountPaid, inv.currency, locale)}
                </span>
                {inv.hostedUrl ? (
                  <a
                    href={inv.hostedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {t.invoiceDownload}
                  </a>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 8: The danger card**

Create `src/app/(app)/profile/danger-card.tsx`:

```tsx
"use client";

import { useFormState } from "react-dom";
import { AlertCircle } from "lucide-react";
import { deleteAccount, type DeleteState } from "@/lib/account/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { problemText } from "./problem-text";

export function DangerCard({ email }: { email: string }) {
  const t = useI18n().dict.profile;
  const [state, formAction] = useFormState<DeleteState, FormData>(deleteAccount, {});
  const error = problemText(t.errors, state?.error);

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">{t.danger}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t.dangerBody}</p>
        <form action={formAction} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="confirm">{t.dangerConfirmLabel}</Label>
            <Input id="confirm" name="confirm" dir="ltr" placeholder={email} required />
          </div>
          {error && (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
          <PendingButton label={t.deleteAccount} variant="outline" />
        </form>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 9: Compose the page**

Replace `src/app/(app)/profile/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { getSession, getAuthProviders } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { usingMockDb } from "@/lib/db";
import { listInvoices } from "@/lib/billing/invoices";
import { OneShotToast } from "@/components/feedback/one-shot-toast";
import { BackButton } from "@/components/layout/back-button";
import { ProfileCard } from "./profile-card";
import { PasswordCard } from "./password-card";
import { PlanCard } from "./plan-card";
import { InvoicesCard } from "./invoices-card";
import { DangerCard } from "./danger-card";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: { upgraded?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");

  const { dict, locale } = getServerI18n();
  const isMock = usingMockDb();
  const providers = await getAuthProviders();
  const canChangePassword = providers.includes("email");
  const invoices = await listInvoices(user);
  const isSuperadmin = user.role === "superadmin";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-12">
      {user.is_pro && searchParams.upgraded === "1" && (
        <OneShotToast message={dict.profile.proActive} />
      )}

      <BackButton href="/" />

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{dict.profile.title}</h1>
        <p className="text-sm text-muted-foreground">{user.email}</p>
      </div>

      <ProfileCard username={user.username} email={user.email} />
      <PlanCard user={user} dict={dict.profile} locale={locale} />
      {!isSuperadmin && <InvoicesCard invoices={invoices} dict={dict.profile} locale={locale} />}
      <PasswordCard isMock={isMock} canChangePassword={canChangePassword} />
      {!isSuperadmin && <DangerCard email={user.email} />}
    </div>
  );
}
```

- [ ] **Step 10: Build check**

Run: `npx tsc --noEmit`
Expected: PASS. Fix any `ar`/`en` shape mismatch it reports.

- [ ] **Step 11: Browser-verify in mock mode**

With the dev server running (mock mode), signed in as the demo user:
- Username card: change to a new name → "Saved."; reload → persists. Try `admin` → "That username isn't available."
- Plan card: as a free user, see the upgrade button; click Upgrade (mock grants Pro) → reload shows the Pro state with **Cancel**; click Cancel (mock) → back to free/upgrade.
- Password card: shows the demo-mode notice (mock has no real passwords).
- Invoices card: empty state.
- Danger card: type the wrong email → "That doesn't match your email."; type the correct email → account removed, redirected to `/login`. (Re-seed by restarting the dev server.)
- Sign in as the superadmin: confirm no invoices card and no danger card, and the plan card shows the unlimited note.
- Re-check the whole page in Arabic (RTL) and dark theme; capture a screenshot for the handoff.

- [ ] **Step 12: Commit**

```bash
git add "src/app/(app)/profile" src/i18n/dictionaries/en.ts src/i18n/dictionaries/ar.ts
git commit -m "feat(profile): full account page — username, password, plan, invoices, delete"
```

---

### Task 12: Navbar shows the username

The label and avatar initials use the username, falling back to email.

**Files:**
- Modify: `src/components/layout/user-menu.tsx`
- Modify: `src/components/layout/navbar.tsx`

**Interfaces:**
- Consumes: `AppUser.username`.
- Produces: `UserMenu` gains a `username: string | null` prop.

- [ ] **Step 1: Widen `initials` and add the prop in `user-menu.tsx`**

Replace the `initials` helper and add `username` to the props:

```tsx
function initials(label: string): string {
  const name = label.includes("@") ? label.split("@")[0] : label;
  return (name || label).slice(0, 2).toUpperCase();
}
```

Add `username: string | null;` to the `UserMenu` prop type, and compute a display label:

```tsx
export function UserMenu({
  email,
  username,
  role,
  credits,
  unlimited,
  isSuperadmin,
  locale,
}: {
  email: string;
  username: string | null;
  role: Role;
  credits: number;
  unlimited: boolean;
  isSuperadmin: boolean;
  locale: Locale;
}) {
  // ...
  const label = username ?? email;
```

Use `initials(label)` in the trigger and `{label}` (not `{email}`) in the `DropdownMenuLabel`'s name line. Leave the rest unchanged.

- [ ] **Step 2: Pass the prop from `navbar.tsx`**

In `src/components/layout/navbar.tsx`, add to the `<UserMenu>` props:

```tsx
          username={user.username}
```

- [ ] **Step 3: Build check**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 4: Browser-verify**

Signed in as the demo user (username `demo`), open the user menu: the avatar shows `DE` and the label reads `demo`. Sign in as a user with no username (e.g. one created via a hypothetical OTP path, or temporarily null the demo seed) → falls back to the email and its initials.

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/user-menu.tsx src/components/layout/navbar.tsx
git commit -m "feat(nav): show username in the user menu, falling back to email"
```

---

# Self-Review

Checked the plan against the spec with fresh eyes.

**Spec coverage:**

| Spec section | Task |
|---|---|
| §1.1 schema (username, username_lower, index, subscription cols) | Task 1 |
| §1.2 types, DB mirroring, `getUserByUsername`/`setUsername`, `updateUser` fix | Tasks 1, 3 |
| §1.3 `normalizeUsername`/`isReservedUsername`, nullable rationale | Task 2 |
| §1.4 `validateSignUpInput` object arg, new codes, precedence | Task 4 |
| §1.5 identifier resolution, safety, mock parity, OTP stays email-only | Task 5 |
| §1.6 username metadata, `ensureUser` retry, `getSession` re-validate | Tasks 3, 5 |
| §1.7 form fields, mode-keyed remount, auth i18n keys | Task 6 |
| §2.1 file layout | Task 11 |
| §2.2 typed-state vs void actions | Tasks 9, 10, 11 |
| §2.3 username card incl. null-username prompt | Task 11 |
| §2.4 password re-auth, mock/Google notices, `getAuthProviders` | Tasks 9, 11 |
| §2.5 plan card branch order, cancel/resume, portal relabel | Tasks 10, 11 |
| §2.6 `listInvoices`, `formatInvoiceAmount`, outage tolerance | Task 8 |
| §2.7 delete guard, cancel-first ordering, admin exemption, `deleteUser` | Tasks 3, 9 |
| §2.8 webhook created/updated/deleted + shared resolver | Task 10 |
| §2.9 navbar username | Task 12 |
| Mock mode table | Tasks 3, 5, 9, 10, 11 |
| i18n parity via `typeof en` and bound `problemText` | Tasks 6, 11 |
| Testing (units listed) | Tasks 2, 3, 4, 7, 8 |
| Operational checklist | Below |

**Placeholder scan:** The plan flags one deliberate cleanup — the dead `body`/`isUnlimited` placeholder in the Task 6 plan-card sketch is explicitly called out to delete, not left as a silent TODO. No other placeholders.

**Type consistency:** `setUsername` returns `{ ok: true; user } | { ok: false; reason: "taken" }` in the interface (Task 3) and is consumed that way in `saveUsername` (Task 9). `ensureUser(input: { id; email; username? })` matches across interface, both backends, and both call sites (`getSession`, mock sign-up). Error-code unions in the actions (Task 9) line up with the `profile.errors` keys (Task 11) and the `problemText` bound. Field names (`identifier`, `username`, `confirm`, `current`, `next`) match between the forms and the actions that read them.

# Operational checklist for the user (post-implementation)

1. Run `supabase/migrations/0004_account_management.sql` in the Supabase SQL editor. It adds the columns and the unique index; existing accounts keep a null username until their owners set one on the profile page.
2. In the Stripe dashboard, add `customer.subscription.created` and `customer.subscription.updated` to the webhook endpoint's enabled events.
3. No new environment variables.

# Not verifiable locally (report as untested)

- Cancel, resume, and real invoice listing need live Stripe keys — verify against Stripe test mode with the webhook forwarded (`stripe listen --forward-to localhost:3000/api/stripe/webhook`).
- The `username_lower` unique-index race and the `ensureUser` null-username fallback need live Postgres — verify against a real Supabase project.
- The password-change re-auth path and `admin.deleteUser` cascade need a live Supabase auth project.
