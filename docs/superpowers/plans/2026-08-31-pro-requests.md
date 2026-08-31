# Pro Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user apply for Pro through a short form, let the superadmin accept or refuse the application in the admin panel, and grant one month of Pro on acceptance — with the grant's end surfaced as an admin alert rather than enforced by a scheduler.

**Architecture:** A new `pro_requests` table holds applications with a `pending | accepted | refused` status, guarded by a partial unique index that permits exactly one pending row per user. Accepting writes the grant window onto the `users` row (`pro_granted_at`, `pro_grant_ends_at`) and sets `is_pro`, so every existing access check keeps working untouched. A `pro_notice_pending` boolean on the same row lets the app fire the "you got Pro" toast once with no extra query. Pure logic (validation, one-month arithmetic, request guards, the overdue-grant selector) lives in small tested modules under `src/lib/pro/`; the UI and server actions are thin shells over them.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript strict, Tailwind + shadcn/ui, Supabase (Postgres), vitest, sonner for toasts.

**Spec:** `docs/superpowers/specs/2026-08-31-pro-requests-design.md`

## Global Constraints

- **Test runner:** `npm test` (vitest, `vitest run`). A single file: `npx vitest run <path>`. Typecheck: `npx tsc --noEmit`.
- **No new runtime dependencies.** Everything needed (sonner, radix dialog, lucide) is already installed. Do not add zod to this feature — validation is hand-written to match `src/lib/auth/errors.ts`.
- **React 18 forms:** use `useFormState` from `react-dom`. `useActionState` does not exist in this React version. Submit buttons are the existing `PendingButton` from `src/app/(app)/admin/sites/pending-button.tsx`.
- **No shadcn select exists.** Dropdowns are native `<select>` with `className="h-9 rounded-[8px] border border-border bg-background px-2 text-sm"`, matching `src/app/(app)/studio/studio-client.tsx:92`.
- **`is_pro` is the only access gate.** Never add a second notion of "has Pro". Never write `subscription_status`, `current_period_end`, `cancel_at_period_end`, `stripe_customer_id` or `stripe_subscription_id` from this feature — the Stripe webhook owns them.
- **Both DB backends, always.** Every method added to the `Database` interface in `src/lib/db/index.ts` must be implemented in `src/lib/db/mock.ts` *and* `src/lib/db/supabase.ts`. Tests run against the mock.
- **Every server action authorizes itself.** User actions call `requireSession()`; admin actions call `requireSuperadmin()`. Both from `src/lib/auth/session.ts`.
- **Error codes, not messages.** Actions return codes; the client maps them to dictionary text through the `problemText` pattern (`src/app/(app)/admin/sites/problem-text.ts`).
- **Both dictionaries move together.** Any key added to `src/i18n/dictionaries/en.ts` must be added to `ar.ts` in the same commit with a real Arabic translation. `Dictionary` is typed from `en`, so a missing Arabic key is a tsc error.
- **Dates:** stored as ISO strings (`toISOString()`), rendered with `formatDate` from `src/lib/utils.ts`.
- **Commit style:** `feat:` / `test:` / `docs:` prefixes, matching the existing log.

---

## File Structure

**Pure logic** (`src/lib/pro/`) — no imports from `next`, no DB, fully unit-tested

| File | Responsibility |
| --- | --- |
| `options.ts` | The four option lists as `const` arrays + their union types, and `KINDS_NEEDING_URL` |
| `validate.ts` | `validateProRequest(raw)` → error code or normalized answers |
| `grant.ts` | `addOneMonth(from)` — same day next month, clamped to month end |
| `guards.ts` | `canRequestPro(user, latest)` → `null` when allowed, or a block code |

**Server actions**

| File | Responsibility |
| --- | --- |
| `src/lib/pro/actions.ts` | `submitProRequest` (user), `acknowledgeProNotice` (user) |
| `src/lib/pro/admin-actions.ts` | `acceptProRequest`, `refuseProRequest` (superadmin) |
| `src/lib/admin/overdue.ts` | `overdueGrants(users)` — pure, tested, shared by the banner |

Two action files rather than one: the user-facing and superadmin-facing sets have different authorization and different consumers, and `src/lib/admin/` vs `src/lib/account/` is the split the codebase already uses.

**Data layer**

| File | Responsibility |
| --- | --- |
| `supabase/migrations/0008_pro_requests.sql` | Table, partial unique index, three user columns |
| `src/lib/types.ts` | `ProRequest`, `ProRequestStatus`, three new `AppUser` fields |
| `src/lib/db/index.ts` | Six new `Database` methods + `ProRequestInput` / `ProRequestDecision` |
| `src/lib/db/mock.ts` | In-memory implementation + one seeded pending request |
| `src/lib/db/supabase.ts` | PostgREST implementation + `rowToProRequest` |

**UI**

| File | Responsibility |
| --- | --- |
| `src/app/(app)/profile/pro-request-dialog.tsx` | The application form in a dialog |
| `src/app/(app)/profile/pro-problem-text.ts` | Error-code → dictionary text for this form |
| `src/app/(app)/profile/plan-card.tsx` | Gains the ask / pending / granted states |
| `src/components/feedback/pro-notice-toast.tsx` | Fires the accept toast once, clears the flag |
| `src/app/(app)/admin/pro-requests/page.tsx` | Queue + history |
| `src/app/(app)/admin/pro-requests/request-card.tsx` | One application, with Accept / Refuse |
| `src/app/(app)/admin/overdue-banner.tsx` | The ended-grant alert |

---

## Task Overview

| # | Task | Deliverable |
| --- | --- | --- |
| 1 | Migration + types | Schema and TypeScript shapes agree |
| 2 | Options + validation | `validateProRequest` with a full test table |
| 3 | Grant arithmetic | `addOneMonth` with month-end and leap-year tests |
| 4 | Request guards | `canRequestPro` for all five states |
| 5 | DB contract + mock backend | Requests round-trip in memory |
| 6 | Supabase backend | Same six methods against PostgREST |
| 7 | User actions | `submitProRequest`, `acknowledgeProNotice` |
| 8 | Admin actions | `acceptProRequest`, `refuseProRequest` |
| 9 | Overdue selector | `overdueGrants` + `setUserPro` clears the window |
| 10 | Dictionary strings | Every string this feature renders, en + ar |
| 11 | Profile UI | Dialog, plan-card states, page wiring |
| 12 | Accept notice | Toast fires once, flag clears |
| 13 | Admin review page | Queue, history, accept/refuse buttons |
| 14 | Admin dashboard | Stat card, overdue banner, "Pro until" column |
| 15 | Full verification | tsc, suite, manual walkthrough |

---

## Task 1: Migration + domain types

**Files:**
- Create: `supabase/migrations/0008_pro_requests.sql`
- Modify: `src/lib/types.ts` (add to `AppUser`, append new types)
- Modify: `src/lib/db/supabase.ts:39-55` (`rowToUser` maps the new columns)
- Modify: `src/lib/db/mock.ts` (seeded users get the new fields)

**Interfaces:**
- Consumes: nothing.
- Produces: `ProRequest`, `ProRequestStatus`, and `AppUser.pro_granted_at`, `AppUser.pro_grant_ends_at`, `AppUser.pro_notice_pending`. Every later task depends on these names.

This task has no unit test: it is a schema and a set of type declarations, and `npx tsc --noEmit` is the check that catches a mismatch (every `AppUser` literal in the codebase must gain the new fields or fail to compile).

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/0008_pro_requests.sql`:

```sql
-- Pro requests: a user applies for Pro, the superadmin accepts or refuses.
--
-- Accepting grants one month, recorded as a window on the users row. Nothing
-- expires the grant automatically — /admin raises an alert once
-- pro_grant_ends_at has passed and the superadmin revokes with the existing
-- toggle. The columns the Stripe webhook owns (subscription_status,
-- current_period_end, cancel_at_period_end) are deliberately untouched, so a
-- real subscription can never collide with a manual grant.

create table if not exists public.pro_requests (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  status          text not null default 'pending'
                  check (status in ('pending','accepted','refused')),

  -- Applicant answers. Self-reported; profile_url is a link for the superadmin
  -- to check by hand, nothing verifies ownership of it.
  full_name       text not null,
  applicant_kind  text not null,
  profile_url     text,
  found_us_on     text not null,
  audience_size   text,
  country         text,
  intended_use    text,
  pitch           text,

  created_at      timestamptz not null default now(),
  decided_at      timestamptz,
  decided_by      uuid references public.users(id) on delete set null,
  grant_starts_at timestamptz,
  grant_ends_at   timestamptz
);
```

Continue in the same file:

```sql
-- One open application per user. This index — not the UI, and not the check in
-- the server action — is what makes "you cannot ask again while it is pending"
-- true under a double-click or two open tabs.
create unique index if not exists pro_requests_one_pending
  on public.pro_requests (user_id) where status = 'pending';

create index if not exists pro_requests_status_idx
  on public.pro_requests (status, created_at desc);

alter table public.pro_requests enable row level security;
-- No policies, exactly like content_packs (0007): every read and write goes
-- through a server action under the service role, which bypasses RLS.

alter table public.users
  add column if not exists pro_granted_at     timestamptz,
  add column if not exists pro_grant_ends_at  timestamptz,
  -- Set when a request is accepted, cleared once the toast has been shown.
  -- Lives here so the accept notice costs no extra query: it rides on the user
  -- row every request already loads.
  add column if not exists pro_notice_pending boolean not null default false;
```

- [ ] **Step 2: Add the fields to `AppUser`**

In `src/lib/types.ts`, inside `interface AppUser`, after `deleted_at`:

```ts
  // Manual Pro grant window (migration 0008). Null for Pro switched on directly
  // with the admin toggle, which stays indefinite. Nothing expires the grant
  // automatically; /admin alerts once pro_grant_ends_at has passed.
  pro_granted_at: string | null;      // ISO
  pro_grant_ends_at: string | null;   // ISO
  /** True between accepting a request and the applicant seeing the toast once. */
  pro_notice_pending: boolean;
```

- [ ] **Step 3: Append the request types**

At the end of `src/lib/types.ts`:

```ts
export type ProRequestStatus = "pending" | "accepted" | "refused";

/**
 * A Pro application (mirrors the `pro_requests` table). The answers are
 * self-reported; `profile_url` is a link for the superadmin to check by hand.
 */
export interface ProRequest {
  id: string;
  user_id: string;
  status: ProRequestStatus;
  full_name: string;
  applicant_kind: string;
  profile_url: string | null;
  found_us_on: string;
  audience_size: string | null;
  country: string | null;
  intended_use: string | null;
  pitch: string | null;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  grant_starts_at: string | null;
  grant_ends_at: string | null;
}
```

The answer fields are typed `string`, not the unions from Task 2: a row written before an option list changed must still load. Validation constrains what goes *in*; reads stay permissive.

- [ ] **Step 4: Map the new columns in the Supabase backend**

In `src/lib/db/supabase.ts`, in `rowToUser` (around line 39), after `deleted_at`:

```ts
    pro_granted_at: row.pro_granted_at ?? null,
    pro_grant_ends_at: row.pro_grant_ends_at ?? null,
    pro_notice_pending: row.pro_notice_pending ?? false,
```

- [ ] **Step 5: Fix every `AppUser` literal tsc now rejects**

Run `npx tsc --noEmit`. It will list every place an `AppUser` is built by hand. Add the three fields to each:

```ts
    pro_granted_at: null,
    pro_grant_ends_at: null,
    pro_notice_pending: false,
```

Expect these sites: the three seeded users in `src/lib/db/mock.ts` (`admin`, `demo`, `jane`), `ensureUser` in the same file, and any user fixture in `src/lib/auth/me.test.ts` or other test files. Give `jane` a live grant instead of nulls, since Task 5 seeds her a request and Task 14's banner needs something to show:

```ts
    // An accepted grant that has already run out, so /admin opens with the
    // overdue-grant banner populated in mock mode.
    pro_granted_at: daysAgo(40),
    pro_grant_ends_at: daysAgo(9),
    pro_notice_pending: false,
```

- [ ] **Step 6: Verify the typecheck is clean**

Run: `npx tsc --noEmit`
Expected: no output.

Run: `npm test`
Expected: 33 files, all passing. (Nothing tests the new fields yet; this confirms nothing broke.)

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0008_pro_requests.sql src/lib/types.ts src/lib/db/mock.ts src/lib/db/supabase.ts
git commit -m "feat: pro_requests schema and types"
```

- [ ] **Step 8: Apply the migration to Supabase**

Paste `supabase/migrations/0008_pro_requests.sql` into the Supabase SQL editor for the project in `.env.local` and run it. The app reads `pro_notice_pending` on every request from Task 12 onward, so live mode breaks until this is applied. Mock mode does not need it.

---

## Task 2: Options + validation

**Files:**
- Create: `src/lib/pro/options.ts`
- Create: `src/lib/pro/validate.ts`
- Test: `src/lib/pro/validate.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `APPLICANT_KINDS`, `FOUND_US_OPTIONS`, `AUDIENCE_SIZES`, `INTENDED_USES` (readonly `const` arrays), `KINDS_NEEDING_URL`, and the union types `ApplicantKind`, `FoundUsOn`, `AudienceSize`, `IntendedUse`.
  - `validateProRequest(raw: Record<string, unknown>): ProRequestValidation`
  - `type ProRequestProblem = "nameInvalid" | "kindInvalid" | "urlRequired" | "urlInvalid" | "sourceInvalid" | "audienceInvalid" | "countryInvalid" | "useInvalid" | "pitchTooLong"`
  - `interface ProRequestAnswers` — the normalized, storable answers.

- [ ] **Step 1: Write the options module**

Create `src/lib/pro/options.ts`:

```ts
/**
 * The option lists behind the Pro application form.
 *
 * One source for three consumers: the form's <select> elements, the validator,
 * and the dictionary label maps. Adding an option here makes tsc demand a label
 * for it in both dictionaries, which is the point.
 */

export const APPLICANT_KINDS = [
  "person",
  "developer",
  "founder",
  "influencer",
  "blogger",
  "other",
] as const;
export type ApplicantKind = (typeof APPLICANT_KINDS)[number];

/**
 * Roles that must supply a link. These are the claims worth checking: an
 * influencer or blogger is asking for Pro on the strength of an audience, and
 * "other" is asking on the strength of something only they can point at.
 */
export const KINDS_NEEDING_URL: readonly ApplicantKind[] = [
  "influencer",
  "blogger",
  "other",
];

export const FOUND_US_OPTIONS = [
  "instagram",
  "x",
  "reddit",
  "tiktok",
  "youtube",
  "friend",
  "search",
  "other",
] as const;
export type FoundUsOn = (typeof FOUND_US_OPTIONS)[number];

export const AUDIENCE_SIZES = [
  "none",
  "under_1k",
  "1k_10k",
  "10k_100k",
  "over_100k",
] as const;
export type AudienceSize = (typeof AUDIENCE_SIZES)[number];

export const INTENDED_USES = [
  "personal",
  "client_work",
  "content",
  "research",
] as const;
export type IntendedUse = (typeof INTENDED_USES)[number];

export const NAME_MIN = 2;
export const NAME_MAX = 80;
export const COUNTRY_MAX = 56; // longest country name in common use
export const PITCH_MAX = 300;
```

- [ ] **Step 2: Write the failing test**

Create `src/lib/pro/validate.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateProRequest } from "./validate";
import { PITCH_MAX } from "./options";

/** A complete, valid submission. Each test overrides one field. */
const good = {
  full_name: "Sara Ahmed",
  applicant_kind: "developer",
  profile_url: "",
  found_us_on: "reddit",
  audience_size: "",
  country: "",
  intended_use: "",
  pitch: "",
};

function problem(patch: Record<string, unknown>): string | null {
  const result = validateProRequest({ ...good, ...patch });
  return result.ok ? null : result.problem;
}

describe("validateProRequest", () => {
  it("accepts the minimum viable submission", () => {
    const result = validateProRequest(good);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.full_name).toBe("Sara Ahmed");
    expect(result.answers.applicant_kind).toBe("developer");
  });

  it("trims the name and stores empty optionals as null", () => {
    const result = validateProRequest({ ...good, full_name: "  Sara  " });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.full_name).toBe("Sara");
    expect(result.answers.profile_url).toBeNull();
    expect(result.answers.audience_size).toBeNull();
    expect(result.answers.country).toBeNull();
    expect(result.answers.intended_use).toBeNull();
    expect(result.answers.pitch).toBeNull();
  });

  it.each([
    ["", "nameInvalid"],
    ["   ", "nameInvalid"],
    ["A", "nameInvalid"],
    ["x".repeat(81), "nameInvalid"],
  ])("rejects the name %j", (full_name, expected) => {
    expect(problem({ full_name })).toBe(expected);
  });

  it("accepts a name at each boundary", () => {
    expect(problem({ full_name: "Jo" })).toBeNull();
    expect(problem({ full_name: "x".repeat(80) })).toBeNull();
  });
});
```

- [ ] **Step 3: Add the remaining test cases**

Append inside the same `describe` block:

```ts
  it("rejects a role that is not on the list", () => {
    expect(problem({ applicant_kind: "wizard" })).toBe("kindInvalid");
    expect(problem({ applicant_kind: "" })).toBe("kindInvalid");
  });

  it.each(["influencer", "blogger", "other"])(
    "requires a URL from a %s",
    (applicant_kind) => {
      expect(problem({ applicant_kind, profile_url: "" })).toBe("urlRequired");
      expect(
        problem({ applicant_kind, profile_url: "https://x.com/sara" }),
      ).toBeNull();
    },
  );

  it.each(["person", "developer", "founder"])(
    "does not require a URL from a %s",
    (applicant_kind) => {
      expect(problem({ applicant_kind, profile_url: "" })).toBeNull();
    },
  );

  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "not a url",
    "http://localhost",
    "ftp://files.example.com",
    "https://",
  ])("rejects the URL %j", (profile_url) => {
    expect(problem({ applicant_kind: "blogger", profile_url })).toBe(
      "urlInvalid",
    );
  });

  it("normalizes a URL typed without a scheme", () => {
    const result = validateProRequest({
      ...good,
      applicant_kind: "blogger",
      profile_url: "  sara.blog/about  ",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.profile_url).toBe("https://sara.blog/about");
  });

  it("keeps a URL supplied by a role that does not need one", () => {
    const result = validateProRequest({
      ...good,
      profile_url: "https://sara.dev",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answers.profile_url).toBe("https://sara.dev");
  });

  it("rejects a referral source that is not on the list", () => {
    expect(problem({ found_us_on: "carrier pigeon" })).toBe("sourceInvalid");
    expect(problem({ found_us_on: "" })).toBe("sourceInvalid");
  });

  it("rejects an audience size that is not on the list", () => {
    expect(problem({ audience_size: "loads" })).toBe("audienceInvalid");
    expect(problem({ audience_size: "10k_100k" })).toBeNull();
  });

  it("rejects an intended use that is not on the list", () => {
    expect(problem({ intended_use: "mischief" })).toBe("useInvalid");
    expect(problem({ intended_use: "research" })).toBeNull();
  });

  it("rejects an overlong country", () => {
    expect(problem({ country: "x".repeat(57) })).toBe("countryInvalid");
    expect(problem({ country: "x".repeat(56) })).toBeNull();
  });

  it("accepts a pitch of exactly the limit and rejects one over", () => {
    expect(problem({ pitch: "x".repeat(PITCH_MAX) })).toBeNull();
    expect(problem({ pitch: "x".repeat(PITCH_MAX + 1) })).toBe("pitchTooLong");
  });

  it("measures the pitch after trimming", () => {
    expect(problem({ pitch: `  ${"x".repeat(PITCH_MAX)}  ` })).toBeNull();
  });

  it("ignores non-string input rather than throwing", () => {
    expect(problem({ full_name: undefined })).toBe("nameInvalid");
    expect(problem({ pitch: 42 })).toBeNull();
    expect(problem({ country: null })).toBeNull();
  });

  it("reports the name before the role", () => {
    expect(problem({ full_name: "", applicant_kind: "wizard" })).toBe(
      "nameInvalid",
    );
  });
});
```

The last two matter. `FormData.get` returns `null` for a field the client omitted, so the validator has to survive non-strings: anything that is not a string is treated as blank, which makes a missing required field fail loudly (`nameInvalid`) and a missing optional one simply absent. Check order is asserted because the dialog shows one message at a time; a shuffled order would silently change which one.

- [ ] **Step 4: Run the test to verify it fails**

Run: `npx vitest run src/lib/pro/validate.test.ts`
Expected: FAIL — `Failed to resolve import "./validate"`.

- [ ] **Step 5: Write the validator**

Create `src/lib/pro/validate.ts`:

```ts
import {
  APPLICANT_KINDS,
  AUDIENCE_SIZES,
  COUNTRY_MAX,
  FOUND_US_OPTIONS,
  INTENDED_USES,
  KINDS_NEEDING_URL,
  NAME_MAX,
  NAME_MIN,
  PITCH_MAX,
  type ApplicantKind,
  type AudienceSize,
  type FoundUsOn,
  type IntendedUse,
} from "./options";

/**
 * Validation for the Pro application form.
 *
 * Returns a problem code rather than a message, like `lib/auth/errors.ts`, so
 * the text stays in the dictionaries and both locales render the same failure.
 * The order of the checks is part of the contract: the form shows one message,
 * and the tests pin which one.
 */

export type ProRequestProblem =
  | "nameInvalid"
  | "kindInvalid"
  | "urlRequired"
  | "urlInvalid"
  | "sourceInvalid"
  | "audienceInvalid"
  | "countryInvalid"
  | "useInvalid"
  | "pitchTooLong";

/** The answers as they are stored: trimmed, with blanks collapsed to null. */
export interface ProRequestAnswers {
  full_name: string;
  applicant_kind: ApplicantKind;
  profile_url: string | null;
  found_us_on: FoundUsOn;
  audience_size: AudienceSize | null;
  country: string | null;
  intended_use: IntendedUse | null;
  pitch: string | null;
}

export type ProRequestValidation =
  | { ok: true; answers: ProRequestAnswers }
  | { ok: false; problem: ProRequestProblem };

/** Trim a form value. Anything that is not a string counts as blank. */
function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isOneOf<T extends string>(
  options: readonly T[],
  value: string,
): value is T {
  return (options as readonly string[]).includes(value);
}
```

- [ ] **Step 6: Add the URL normalizer to the same file**

```ts
/**
 * Normalize a self-reported profile link, or null if it is not usable.
 *
 * A bare "sara.blog/about" is what people actually type, so a missing scheme is
 * assumed to be https rather than rejected. Everything else is a real check: the
 * scheme must be http(s) (this is what keeps `javascript:` and `data:` out of an
 * href the superadmin will click), and the host must contain a dot, which
 * rejects "localhost" and single-word typos.
 */
export function normalizeProfileUrl(raw: string): string | null {
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname.includes(".")) return null;
  if (url.hostname.startsWith(".") || url.hostname.endsWith(".")) return null;
  return url.toString().replace(/\/$/, "");
}
```

`new URL("https://sara.blog/about").toString()` keeps the path as typed; the trailing-slash strip only affects a bare host, so `sara.dev` stores as `https://sara.dev` rather than `https://sara.dev/`, which is what the test expects.

- [ ] **Step 7: Add the validator to the same file**

```ts
export function validateProRequest(
  raw: Record<string, unknown>,
): ProRequestValidation {
  const full_name = text(raw.full_name);
  if (full_name.length < NAME_MIN || full_name.length > NAME_MAX) {
    return { ok: false, problem: "nameInvalid" };
  }

  const kind = text(raw.applicant_kind);
  if (!isOneOf(APPLICANT_KINDS, kind)) {
    return { ok: false, problem: "kindInvalid" };
  }

  const rawUrl = text(raw.profile_url);
  const needsUrl = KINDS_NEEDING_URL.includes(kind);
  if (needsUrl && !rawUrl) return { ok: false, problem: "urlRequired" };
  let profile_url: string | null = null;
  if (rawUrl) {
    profile_url = normalizeProfileUrl(rawUrl);
    if (!profile_url) return { ok: false, problem: "urlInvalid" };
  }

  const source = text(raw.found_us_on);
  if (!isOneOf(FOUND_US_OPTIONS, source)) {
    return { ok: false, problem: "sourceInvalid" };
  }

  const rawAudience = text(raw.audience_size);
  if (rawAudience && !isOneOf(AUDIENCE_SIZES, rawAudience)) {
    return { ok: false, problem: "audienceInvalid" };
  }

  const country = text(raw.country);
  if (country.length > COUNTRY_MAX) {
    return { ok: false, problem: "countryInvalid" };
  }

  const rawUse = text(raw.intended_use);
  if (rawUse && !isOneOf(INTENDED_USES, rawUse)) {
    return { ok: false, problem: "useInvalid" };
  }

  const pitch = text(raw.pitch);
  if (pitch.length > PITCH_MAX) {
    return { ok: false, problem: "pitchTooLong" };
  }

  return {
    ok: true,
    answers: {
      full_name,
      applicant_kind: kind,
      profile_url,
      found_us_on: source,
      audience_size: rawAudience ? (rawAudience as AudienceSize) : null,
      country: country || null,
      intended_use: rawUse ? (rawUse as IntendedUse) : null,
      pitch: pitch || null,
    },
  };
}
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `npx vitest run src/lib/pro/validate.test.ts`
Expected: PASS, all cases.

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 9: Commit**

```bash
git add src/lib/pro/options.ts src/lib/pro/validate.ts src/lib/pro/validate.test.ts
git commit -m "feat: pro request validation"
```

---

## Task 3: Grant arithmetic

**Files:**
- Create: `src/lib/pro/grant.ts`
- Test: `src/lib/pro/grant.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `addOneMonth(from: Date): Date`. Task 8 calls it to compute `grant_ends_at`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/pro/grant.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { addOneMonth } from "./grant";

/** Compare as an ISO date so a timezone never enters the assertion. */
function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

describe("addOneMonth", () => {
  it("keeps the same day in the next month", () => {
    expect(iso(addOneMonth(new Date("2026-03-15T10:30:00Z")))).toBe(
      "2026-04-15",
    );
  });

  it("clamps 31 January to the end of February", () => {
    // Naive setMonth(+1) here yields 3 March, silently handing out three extra
    // days. This is the case the function exists for.
    expect(iso(addOneMonth(new Date("2026-01-31T00:00:00Z")))).toBe(
      "2026-02-28",
    );
  });

  it("clamps to 29 February in a leap year", () => {
    expect(iso(addOneMonth(new Date("2028-01-31T00:00:00Z")))).toBe(
      "2028-02-29",
    );
  });

  it("clamps 31 May to 30 June", () => {
    expect(iso(addOneMonth(new Date("2026-05-31T00:00:00Z")))).toBe(
      "2026-06-30",
    );
  });

  it("rolls the year over from December", () => {
    expect(iso(addOneMonth(new Date("2026-12-15T00:00:00Z")))).toBe(
      "2027-01-15",
    );
  });

  it("keeps 30 April as 30 May", () => {
    expect(iso(addOneMonth(new Date("2026-04-30T00:00:00Z")))).toBe(
      "2026-05-30",
    );
  });

  it("preserves the time of day", () => {
    const end = addOneMonth(new Date("2026-03-15T10:30:00Z"));
    expect(end.toISOString()).toBe("2026-04-15T10:30:00.000Z");
  });

  it("does not mutate its argument", () => {
    const from = new Date("2026-03-15T00:00:00Z");
    addOneMonth(from);
    expect(from.toISOString()).toBe("2026-03-15T00:00:00.000Z");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/lib/pro/grant.test.ts`
Expected: FAIL — `Failed to resolve import "./grant"`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/pro/grant.ts`:

```ts
/**
 * How long a manual Pro grant lasts.
 *
 * One month means the same day next month, not 30 days: a grant made on the 5th
 * ends on the 5th, which is what the applicant will read on their plan card. The
 * only wrinkle is a source day that the target month does not have — `setMonth`
 * alone turns 31 January into 3 March — so the day is clamped to the target
 * month's last day.
 */
export function addOneMonth(from: Date): Date {
  const end = new Date(from.getTime());
  const day = end.getUTCDate();
  // Move to the 1st first, so the month arithmetic cannot overflow, then clamp.
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const lastDay = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
  ).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}
```

`Date.UTC(y, m + 1, 0)` is day zero of the following month, i.e. the last day of this one — the standard trick, and the reason no month-length table is needed.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/lib/pro/grant.test.ts`
Expected: PASS, 8 cases.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pro/grant.ts src/lib/pro/grant.test.ts
git commit -m "feat: one-month grant arithmetic"
```

---

## Task 4: Request guards

**Files:**
- Create: `src/lib/pro/guards.ts`
- Test: `src/lib/pro/guards.test.ts`

**Interfaces:**
- Consumes: `AppUser` (Task 1), `ProRequest` (Task 1).
- Produces:
  - `type ProRequestBlock = "notEligible" | "alreadyPending"`
  - `canRequestPro(user: AppUser, latest: ProRequest | null): ProRequestBlock | null` — null means allowed.

The plan card (Task 11) and `submitProRequest` (Task 7) both call this, which is why it is a pure function rather than a check inlined in the action: the button and the server must agree.

- [ ] **Step 1: Write the failing test**

Create `src/lib/pro/guards.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { canRequestPro } from "./guards";
import type { AppUser, ProRequest } from "@/lib/types";

function user(patch: Partial<AppUser> = {}): AppUser {
  return {
    id: "u1",
    email: "sara@example.com",
    username: "sara",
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

function request(status: ProRequest["status"]): ProRequest {
  return {
    id: "r1",
    user_id: "u1",
    status,
    full_name: "Sara Ahmed",
    applicant_kind: "developer",
    profile_url: null,
    found_us_on: "reddit",
    audience_size: null,
    country: null,
    intended_use: null,
    pitch: null,
    created_at: "2026-08-10T00:00:00.000Z",
    decided_at: null,
    decided_by: null,
    grant_starts_at: null,
    grant_ends_at: null,
  };
}

describe("canRequestPro", () => {
  it("allows a free user who has never applied", () => {
    expect(canRequestPro(user(), null)).toBeNull();
  });

  it("blocks a user with a pending application", () => {
    expect(canRequestPro(user(), request("pending"))).toBe("alreadyPending");
  });

  it("allows a refused user to apply again", () => {
    expect(canRequestPro(user(), request("refused"))).toBeNull();
  });

  it("blocks a user who is already Pro", () => {
    expect(canRequestPro(user({ is_pro: true }), request("accepted"))).toBe(
      "notEligible",
    );
  });

  it("blocks a superadmin", () => {
    expect(canRequestPro(user({ role: "superadmin" }), null)).toBe(
      "notEligible",
    );
  });

  it("reports Pro before pending when a row is somehow both", () => {
    // Defensive: if Pro was granted by the toggle while an application sat
    // pending, the user is not eligible — that is the more useful message.
    expect(canRequestPro(user({ is_pro: true }), request("pending"))).toBe(
      "notEligible",
    );
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/lib/pro/guards.test.ts`
Expected: FAIL — `Failed to resolve import "./guards"`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/pro/guards.ts`:

```ts
import type { AppUser, ProRequest } from "@/lib/types";

/**
 * Why a user may not apply for Pro. `null` from `canRequestPro` means they may.
 *
 * Shared by the plan card and `submitProRequest` so the button and the server
 * cannot disagree: the UI hides the button for the same reason the action
 * refuses the submission.
 */
export type ProRequestBlock = "notEligible" | "alreadyPending";

export function canRequestPro(
  user: AppUser,
  latest: ProRequest | null,
): ProRequestBlock | null {
  // Superadmins already have unlimited access; Pro users have nothing to ask for.
  if (user.role === "superadmin" || user.is_pro) return "notEligible";
  if (latest?.status === "pending") return "alreadyPending";
  // A refusal is silent and carries no cooldown, by decision. If that needs to
  // change, a "N days since decided_at" clause goes here and nowhere else.
  return null;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/lib/pro/guards.test.ts`
Expected: PASS, 6 cases.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pro/guards.ts src/lib/pro/guards.test.ts
git commit -m "feat: pro request eligibility guard"
```

---

## Task 5: Database contract + mock backend

**Files:**
- Modify: `src/lib/db/index.ts` (two input types + six interface methods)
- Modify: `src/lib/db/mock.ts` (store slot, seed, implementation)
- Test: `src/lib/db/mock-pro-requests.test.ts`

**Interfaces:**
- Consumes: `ProRequest`, `ProRequestStatus` (Task 1).
- Produces, on `Database`:
  - `createProRequest(input: ProRequestInput): Promise<ProRequest>`
  - `getLatestProRequest(userId: string): Promise<ProRequest | null>`
  - `getProRequestById(id: string): Promise<ProRequest | null>`
  - `listProRequests(status?: ProRequestStatus): Promise<ProRequest[]>`
  - `countPendingProRequests(): Promise<number>`
  - `decideProRequest(id: string, patch: ProRequestDecision): Promise<ProRequest | null>`
  - and the types `ProRequestInput`, `ProRequestDecision`.

`createProRequest` rejects a second pending row with a thrown error carrying `code === "23505"`, in both backends — Supabase because the partial unique index says so, the mock because Task 7's action must be testable against the same failure.

- [ ] **Step 1: Add the input types to `src/lib/db/index.ts`**

After `SiteEntryCounts`, before the `Database` interface:

```ts
/**
 * A Pro application on the way in. The answers arrive already validated and
 * normalized by `validateProRequest`; `status`, `created_at` and the decision
 * columns are the database's business.
 */
export interface ProRequestInput {
  user_id: string;
  full_name: string;
  applicant_kind: string;
  profile_url: string | null;
  found_us_on: string;
  audience_size: string | null;
  country: string | null;
  intended_use: string | null;
  pitch: string | null;
}

/**
 * The superadmin's verdict. The grant window is set only when accepting; a
 * refusal carries status + decided_by and nothing else.
 */
export interface ProRequestDecision {
  status: ProRequestStatus;
  decided_by: string;
  grant_starts_at?: string | null;
  grant_ends_at?: string | null;
}
```

Extend the type import at the top of the file:

```ts
import type {
  AppUser,
  Scan,
  AnalysisResult,
  Locale,
  SiteEntry,
  ProRequest,
  ProRequestStatus,
} from "@/lib/types";
```

- [ ] **Step 2: Add the six methods to the `Database` interface**

At the end of the interface, after `upsertSiteEntries`:

```ts
  /**
   * Insert an application. Throws with `code === "23505"` when the user already
   * has a pending one — the partial unique index, not a read-then-write check,
   * is what makes that true under a double-click.
   */
  createProRequest(input: ProRequestInput): Promise<ProRequest>;
  /** The user's most recent application, whatever its status. Drives the plan card. */
  getLatestProRequest(userId: string): Promise<ProRequest | null>;
  getProRequestById(id: string): Promise<ProRequest | null>;
  /** Newest first, like every other list method. Omit `status` for all rows. */
  listProRequests(status?: ProRequestStatus): Promise<ProRequest[]>;
  countPendingProRequests(): Promise<number>;
  /** Record a verdict. Returns null if the id does not exist. */
  decideProRequest(
    id: string,
    patch: ProRequestDecision,
  ): Promise<ProRequest | null>;
```

- [ ] **Step 3: Write the failing test**

Create `src/lib/db/mock-pro-requests.test.ts`:

```ts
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
});
```

- [ ] **Step 4: Add the remaining test cases**

Append inside the same `describe` block:

```ts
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
});
```

`deleteProRequest` is a mock-only helper for exactly this cleanup — it is **not** on the `Database` interface, because nothing in the app deletes an application (the history is the audit trail). Declare it on `MockDatabase` only.

- [ ] **Step 5: Run the test to verify it fails**

Run: `npx vitest run src/lib/db/mock-pro-requests.test.ts`
Expected: FAIL — `db.listProRequests is not a function`.

- [ ] **Step 6: Extend the mock store**

In `src/lib/db/mock.ts`, add to the type imports:

```ts
import type { AppUser, Scan, Locale, SiteEntry, ProRequest } from "@/lib/types";
```

and to the `./index` imports: `ProRequestInput`, `ProRequestDecision`, `ProRequestStatus` is imported from `@/lib/types` instead — add it to the first import list.

Add a slot to `Store`:

```ts
interface Store {
  users: Map<string, AppUser>;
  scans: Map<string, Scan>;
  settings: AdminSettingsRow | null;
  /** site_registry rows, keyed by id. */
  sites: Map<string, SiteEntry>;
  /** pro_requests rows, keyed by id. */
  proRequests: Map<string, ProRequest>;
}
```

- [ ] **Step 7: Seed one pending request**

In `seed()`, after the scans loop and before the `return`:

```ts
  // One pending application, so /admin/pro-requests has something to review on a
  // fresh local run — the same reason users, scans and sites are seeded.
  const proRequests = new Map<string, ProRequest>();
  const janeRequest: ProRequest = {
    id: crypto.randomUUID(),
    user_id: jane.id,
    status: "pending",
    full_name: "Jane Doe",
    applicant_kind: "blogger",
    profile_url: "https://janereads.example.com",
    found_us_on: "reddit",
    audience_size: "1k_10k",
    country: "Jordan",
    intended_use: "content",
    pitch: "I review app terms for my newsletter and want to cite ItsFlag scores.",
    created_at: daysAgo(3),
    decided_at: null,
    decided_by: null,
    grant_starts_at: null,
    grant_ends_at: null,
  };
  proRequests.set(janeRequest.id, janeRequest);
```

and change the return:

```ts
  return { users, scans, settings: null, sites: seedSites(), proRequests };
```

Note the tension with Task 1 Step 5, which gives `jane` an expired grant: she is both Pro-with-an-ended-grant *and* has a pending application. That is deliberate — it populates the overdue banner and the queue at once, and it exercises the `canRequestPro` "Pro before pending" branch in the UI.

- [ ] **Step 8: Implement the methods on `MockDatabase`**

At the end of the class, after `upsertSiteEntries`:

```ts
  async createProRequest(input: ProRequestInput): Promise<ProRequest> {
    const open = [...store().proRequests.values()].find(
      (r) => r.user_id === input.user_id && r.status === "pending",
    );
    if (open) {
      // Mirror Postgres: the partial unique index raises 23505, and the action
      // under test translates that code. Same failure shape in both backends.
      const err = new Error(
        "duplicate key value violates unique constraint \"pro_requests_one_pending\"",
      ) as Error & { code?: string };
      err.code = "23505";
      throw err;
    }
    const row: ProRequest = {
      id: crypto.randomUUID(),
      status: "pending",
      created_at: new Date().toISOString(),
      decided_at: null,
      decided_by: null,
      grant_starts_at: null,
      grant_ends_at: null,
      ...input,
    };
    store().proRequests.set(row.id, row);
    return row;
  }

  async getLatestProRequest(userId: string): Promise<ProRequest | null> {
    const mine = [...store().proRequests.values()].filter(
      (r) => r.user_id === userId,
    );
    return sortByCreatedDesc(mine)[0] ?? null;
  }

  async getProRequestById(id: string): Promise<ProRequest | null> {
    return store().proRequests.get(id) ?? null;
  }

  async listProRequests(status?: ProRequestStatus): Promise<ProRequest[]> {
    const all = [...store().proRequests.values()];
    return sortByCreatedDesc(status ? all.filter((r) => r.status === status) : all);
  }

  async countPendingProRequests(): Promise<number> {
    return (await this.listProRequests("pending")).length;
  }

  async decideProRequest(
    id: string,
    patch: ProRequestDecision,
  ): Promise<ProRequest | null> {
    const current = store().proRequests.get(id);
    if (!current) return null;
    const updated: ProRequest = {
      ...current,
      status: patch.status,
      decided_by: patch.decided_by,
      decided_at: new Date().toISOString(),
      grant_starts_at: patch.grant_starts_at ?? null,
      grant_ends_at: patch.grant_ends_at ?? null,
    };
    store().proRequests.set(id, updated);
    return updated;
  }

  /** Mock-only test helper. Not on the Database contract: the app never deletes. */
  async deleteProRequest(id: string): Promise<void> {
    store().proRequests.delete(id);
  }
```

- [ ] **Step 9: Run the test to verify it passes**

Run: `npx vitest run src/lib/db/mock-pro-requests.test.ts`
Expected: PASS, 8 cases.

`npx tsc --noEmit` will now fail on `SupabaseDatabase`, which does not implement the six new methods. That is Task 6 — do not stub them here, because a stub that returns `[]` is a bug that compiles.

- [ ] **Step 10: Commit**

```bash
git add src/lib/db/index.ts src/lib/db/mock.ts src/lib/db/mock-pro-requests.test.ts
git commit -m "feat: pro request storage contract and mock backend"
```

---

## Task 6: Supabase backend

**Files:**
- Modify: `src/lib/db/supabase.ts` (imports, `rowToUser`, `rowToProRequest`, six methods)

**Interfaces:**
- Consumes: the `Database` methods from Task 5.
- Produces: nothing new. This task makes `npx tsc --noEmit` clean again.

No unit test: the suite has no Supabase harness, and every other method in this file is likewise covered only by the contract test against the mock. The verification here is the typecheck plus the live walkthrough in Task 15.

- [ ] **Step 1: Extend the imports**

```ts
import type {
  AppUser,
  Scan,
  Locale,
  SiteEntry,
  ProRequest,
  ProRequestStatus,
} from "@/lib/types";
import type {
  Database,
  NewScanInput,
  AdminSettingsRow,
  AdminSettingsInput,
  ImageSettingsInput,
  SiteEntryInput,
  SiteEntryCounts,
  SitePage,
  SitePageQuery,
  UpsertSummary,
  ProRequestInput,
  ProRequestDecision,
} from "./index";
```

`rowToUser` already gained the three grant fields in Task 1 Step 4. If that step was skipped, do it now — every read of `pro_notice_pending` depends on it.

- [ ] **Step 2: Add the row mapper**

After `rowToSiteEntry`:

```ts
function rowToProRequest(row: any): ProRequest {
  return {
    id: row.id,
    user_id: row.user_id,
    status: row.status,
    full_name: row.full_name,
    applicant_kind: row.applicant_kind,
    profile_url: row.profile_url ?? null,
    found_us_on: row.found_us_on,
    audience_size: row.audience_size ?? null,
    country: row.country ?? null,
    intended_use: row.intended_use ?? null,
    pitch: row.pitch ?? null,
    created_at: row.created_at,
    decided_at: row.decided_at ?? null,
    decided_by: row.decided_by ?? null,
    grant_starts_at: row.grant_starts_at ?? null,
    grant_ends_at: row.grant_ends_at ?? null,
  };
}
```

- [ ] **Step 3: Implement the six methods**

At the end of the class, after `upsertSiteEntries`:

```ts
  async createProRequest(input: ProRequestInput): Promise<ProRequest> {
    const { data, error } = await this.client
      .from("pro_requests")
      .insert(input)
      .select("*")
      .single();
    // Thrown as-is: the 23505 from pro_requests_one_pending is what
    // submitProRequest turns into "alreadyPending", the same as setUsername
    // does for a taken name.
    if (error) throw error;
    return rowToProRequest(data);
  }

  async getLatestProRequest(userId: string): Promise<ProRequest | null> {
    const { data } = await this.client
      .from("pro_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? rowToProRequest(data) : null;
  }

  async getProRequestById(id: string): Promise<ProRequest | null> {
    const { data } = await this.client
      .from("pro_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data ? rowToProRequest(data) : null;
  }

  async listProRequests(status?: ProRequestStatus): Promise<ProRequest[]> {
    let query = this.client
      .from("pro_requests")
      .select("*")
      .order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(rowToProRequest);
  }

  async countPendingProRequests(): Promise<number> {
    const { count, error } = await this.client
      .from("pro_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (error) throw error;
    return count ?? 0;
  }

  async decideProRequest(
    id: string,
    patch: ProRequestDecision,
  ): Promise<ProRequest | null> {
    const { data, error } = await this.client
      .from("pro_requests")
      .update({
        status: patch.status,
        decided_by: patch.decided_by,
        decided_at: new Date().toISOString(),
        grant_starts_at: patch.grant_starts_at ?? null,
        grant_ends_at: patch.grant_ends_at ?? null,
      })
      .eq("id", id)
      // Only a pending row may be decided, enforced here rather than only in the
      // action: a stale admin page cannot re-grant, because the update matches
      // no row and returns null.
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? rowToProRequest(data) : null;
  }
```

The `.eq("status", "pending")` guard means `decideProRequest` returns null for an already-decided row. Mirror that in the mock so both backends agree — go back to `src/lib/db/mock.ts` and add the same condition:

```ts
    const current = store().proRequests.get(id);
    if (!current || current.status !== "pending") return null;
```

- [ ] **Step 4: Extend the mock test for the pending-only rule**

Append to `src/lib/db/mock-pro-requests.test.ts`, inside the `describe`:

```ts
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
```

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit`
Expected: no output — `SupabaseDatabase` now satisfies the contract.

Run: `npm test`
Expected: all files pass, including the 9 mock pro-request cases.

- [ ] **Step 6: Commit**

```bash
git add src/lib/db/supabase.ts src/lib/db/mock.ts src/lib/db/mock-pro-requests.test.ts
git commit -m "feat: pro requests in the supabase backend"
```

---

## Task 7: User-facing server actions

**Files:**
- Create: `src/lib/pro/actions.ts`
- Test: `src/lib/pro/actions.test.ts`

**Interfaces:**
- Consumes: `validateProRequest` (Task 2), `canRequestPro` (Task 4), the six DB methods (Task 5), `requireSession` from `@/lib/auth/session`.
- Produces:
  - `interface ProRequestState { error?: ProRequestProblem | ProRequestBlock | "failed"; sent?: boolean }`
  - `submitProRequest(prev: ProRequestState, formData: FormData): Promise<ProRequestState>`
  - `acknowledgeProNotice(): Promise<void>`

- [ ] **Step 1: Write the failing test**

Create `src/lib/pro/actions.test.ts`:

```ts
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
```

- [ ] **Step 2: Add the test cases**

Append to the same file:

```ts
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
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/lib/pro/actions.test.ts`
Expected: FAIL — `Failed to resolve import "./actions"`.

- [ ] **Step 4: Write the action file header and state type**

Create `src/lib/pro/actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { canRequestPro, type ProRequestBlock } from "./guards";
import { validateProRequest, type ProRequestProblem } from "./validate";

/**
 * The applicant's side of a Pro request: submit one, and acknowledge the toast
 * that says it was accepted.
 *
 * Like the site-registry actions, these return codes rather than redirecting —
 * the dialog shows the failure next to the field the applicant typed. Every
 * guard is re-checked here because the dialog can be stale (Pro granted by the
 * toggle since the page loaded) or bypassed entirely.
 */
export interface ProRequestState {
  error?: ProRequestProblem | ProRequestBlock | "failed";
  /** Set on success so the dialog can close itself. */
  sent?: boolean;
}
```

- [ ] **Step 5: Write `submitProRequest`**

```ts
export async function submitProRequest(
  _prev: ProRequestState,
  formData: FormData,
): Promise<ProRequestState> {
  const user = await requireSession();
  const db = getDb();

  const latest = await db.getLatestProRequest(user.id);
  const blocked = canRequestPro(user, latest);
  if (blocked) return { error: blocked };

  const validated = validateProRequest({
    full_name: formData.get("full_name"),
    applicant_kind: formData.get("applicant_kind"),
    profile_url: formData.get("profile_url"),
    found_us_on: formData.get("found_us_on"),
    audience_size: formData.get("audience_size"),
    country: formData.get("country"),
    intended_use: formData.get("intended_use"),
    pitch: formData.get("pitch"),
  });
  if (!validated.ok) return { error: validated.problem };

  try {
    await db.createProRequest({ user_id: user.id, ...validated.answers });
  } catch (err) {
    // The partial unique index is the authority on "one open request": two tabs
    // can both pass the check above, and only one insert survives. Report the
    // same code the check would have, not a 500.
    if ((err as { code?: string }).code === "23505") {
      return { error: "alreadyPending" };
    }
    console.error("[pro] request failed:", errMsg(err));
    return { error: "failed" };
  }

  revalidatePath("/profile");
  return { sent: true };
}
```

`formData.get` returns `FormDataEntryValue | null`; the validator takes `unknown` and treats a non-string as blank, so no `String(...)` coercion is needed here — and none is wanted, since `String(null)` would store the text `"null"`.

- [ ] **Step 6: Write `acknowledgeProNotice` and the error helper**

```ts
/**
 * Clear the one-shot accept notice. Called by the toast component after it has
 * fired, so the message appears exactly once and never again — including after
 * a refresh, since the flag lives on the user row rather than in the client.
 */
export async function acknowledgeProNotice(): Promise<void> {
  const user = await requireSession();
  if (!user.pro_notice_pending) return;
  try {
    await getDb().updateUser(user.id, { pro_notice_pending: false });
  } catch (err) {
    // A failure here means the applicant sees the toast twice. Not worth
    // surfacing to them, worth seeing in the logs.
    console.error("[pro] acknowledge failed:", errMsg(err));
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `npx vitest run src/lib/pro/actions.test.ts`
Expected: PASS, 9 cases.

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add src/lib/pro/actions.ts src/lib/pro/actions.test.ts
git commit -m "feat: submit and acknowledge pro requests"
```

---

## Task 8: Admin decision actions

**Files:**
- Create: `src/lib/pro/admin-actions.ts`
- Test: `src/lib/pro/admin-actions.test.ts`

**Interfaces:**
- Consumes: `addOneMonth` (Task 3), the DB methods (Task 5), `requireSuperadmin`.
- Produces: `acceptProRequest(id: string): Promise<void>`, `refuseProRequest(id: string): Promise<void>`.

Both return void: they are called from a `<form action={...}>` with a hidden id, like `removeSiteEntry`, and the page revalidates rather than reporting state. A stale click is not an error to display — `decideProRequest` returns null and nothing happens.

- [ ] **Step 1: Write the failing test**

Create `src/lib/pro/admin-actions.test.ts`:

```ts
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
```

- [ ] **Step 2: Add the test cases**

```ts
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
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/lib/pro/admin-actions.test.ts`
Expected: FAIL — `Failed to resolve import "./admin-actions"`.

- [ ] **Step 4: Write the implementation**

Create `src/lib/pro/admin-actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { addOneMonth } from "./grant";

/**
 * The superadmin's side of a Pro request.
 *
 * Accepting is what grants Pro: it sets `is_pro` — the one access gate — plus
 * the window the overdue banner reads, and arms the applicant's toast. Refusing
 * writes only to the request row: the refusal is silent, by decision.
 *
 * Order matters. The request is decided first, and `decideProRequest` only
 * matches a row that is still pending, so a double click or a stale page cannot
 * grant a second month: the second call finds nothing and returns null before
 * the user is ever touched.
 */
export async function acceptProRequest(id: string): Promise<void> {
  const admin = await requireSuperadmin();
  const db = getDb();

  const now = new Date();
  const starts = now.toISOString();
  const ends = addOneMonth(now).toISOString();

  const decided = await db.decideProRequest(id, {
    status: "accepted",
    decided_by: admin.id,
    grant_starts_at: starts,
    grant_ends_at: ends,
  });
  if (!decided) return;

  await db.updateUser(decided.user_id, {
    is_pro: true,
    pro_granted_at: starts,
    pro_grant_ends_at: ends,
    pro_notice_pending: true,
  });

  revalidatePath("/admin/pro-requests");
  revalidatePath("/admin");
}

export async function refuseProRequest(id: string): Promise<void> {
  const admin = await requireSuperadmin();
  const decided = await getDb().decideProRequest(id, {
    status: "refused",
    decided_by: admin.id,
  });
  if (!decided) return;

  revalidatePath("/admin/pro-requests");
  revalidatePath("/admin");
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/lib/pro/admin-actions.test.ts`
Expected: PASS, 7 cases.

- [ ] **Step 6: Commit**

```bash
git add src/lib/pro/admin-actions.ts src/lib/pro/admin-actions.test.ts
git commit -m "feat: accept and refuse pro requests"
```

---

## Task 9: Overdue-grant selector + toggle-off clears the window

**Files:**
- Create: `src/lib/admin/overdue.ts`
- Modify: `src/lib/admin/actions.ts` (`setUserPro` clears the grant window)
- Test: `src/lib/admin/overdue.test.ts`

**Interfaces:**
- Consumes: `AppUser` (Task 1).
- Produces: `overdueGrants(users: AppUser[], now?: Date): AppUser[]`. Task 14's banner renders it.

This is the piece that replaces automatic expiry: nothing revokes a grant, so the selector's output is what tells the superadmin to. `setUserPro(id, false)` must clear the window, or a revoked user would stay in the banner forever.

- [ ] **Step 1: Write the failing test**

Create `src/lib/admin/overdue.test.ts`:

```ts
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
      user({ id: "recent", is_pro: true, pro_grant_ends_at: "2026-09-14T00:00:00.000Z" }),
      user({ id: "oldest", is_pro: true, pro_grant_ends_at: "2026-08-20T00:00:00.000Z" }),
      user({ id: "middle", is_pro: true, pro_grant_ends_at: "2026-09-01T00:00:00.000Z" }),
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/lib/admin/overdue.test.ts`
Expected: FAIL — `Failed to resolve import "./overdue"`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/admin/overdue.ts`:

```ts
import type { AppUser } from "@/lib/types";

/**
 * Manual Pro grants that have run out and are still active.
 *
 * Nothing expires a grant automatically — deliberately, to avoid a scheduler —
 * so this predicate is the whole enforcement mechanism: /admin lists these and
 * the superadmin revokes with the existing toggle. It is also exactly the
 * predicate a cron job would run, if that ever becomes worthwhile.
 *
 * Computed from the `listUsers()` result the admin page already fetches, so it
 * costs no extra query. Longest overdue first — that is the order to act in.
 */
export function overdueGrants(
  users: AppUser[],
  now: Date = new Date(),
): AppUser[] {
  const cutoff = now.getTime();
  return users
    .filter((u) => {
      if (!u.is_pro || u.deleted_at) return false;
      // Superadmins are unlimited by role, never by grant.
      if (u.role === "superadmin") return false;
      if (!u.pro_grant_ends_at) return false;
      const ends = new Date(u.pro_grant_ends_at).getTime();
      return Number.isFinite(ends) && ends <= cutoff;
    })
    .sort((a, b) =>
      (a.pro_grant_ends_at ?? "").localeCompare(b.pro_grant_ends_at ?? ""),
    );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/lib/admin/overdue.test.ts`
Expected: PASS, 8 cases.

- [ ] **Step 5: Clear the window when Pro is switched off**

In `src/lib/admin/actions.ts`, replace the body of `setUserPro`:

```ts
/**
 * Grant or revoke Pro access for a user. Superadmin only.
 *
 * Switching Pro *off* also clears the manual grant window, which is what removes
 * the user from the overdue-grant banner — the banner's predicate is "Pro and
 * the window has passed", so leaving the dates behind would keep them listed
 * forever. Switching Pro *on* leaves the window null: a toggle grant is
 * indefinite, exactly as it has always been.
 */
export async function setUserPro(
  userId: string,
  makePro: boolean,
): Promise<void> {
  await requireSuperadmin();
  if (!userId) return;
  await getDb().updateUser(
    userId,
    makePro
      ? { is_pro: true }
      : {
          is_pro: false,
          pro_granted_at: null,
          pro_grant_ends_at: null,
          pro_notice_pending: false,
        },
  );
  revalidatePath("/admin");
}
```

- [ ] **Step 6: Verify**

Run: `npx tsc --noEmit`
Expected: no output.

Run: `npm test`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add src/lib/admin/overdue.ts src/lib/admin/overdue.test.ts src/lib/admin/actions.ts
git commit -m "feat: overdue grant selector, clear window on revoke"
```

---

## Task 10: Dictionary strings

**Files:**
- Modify: `src/i18n/dictionaries/en.ts` (new top-level `pro` section, two `profile` keys, `admin.proRequests`)
- Modify: `src/i18n/dictionaries/ar.ts` (the same keys, real Arabic)

**Interfaces:**
- Produces: `Dictionary["pro"]`, `Dictionary["admin"]["proRequests"]`, and `profile.askForPro` / `profile.proRequestPending`. Tasks 11–14 read these; nothing renders text that is not here.

`Dictionary` is inferred from `en`, so a key missing from `ar.ts` is a compile error. Adding both in one commit is not tidiness, it is the only way this compiles.

No test. `npx tsc --noEmit` is the check.

- [ ] **Step 1: Add the `pro` section to `en.ts`**

Insert as a new top-level section after `profile`, before `pricing`:

```ts
  pro: {
    // dialog
    title: "Ask for Pro",
    intro:
      "Tell us who you are and we'll review it by hand. Approved accounts get a free month of Pro.",
    fullName: "Your name",
    fullNamePlaceholder: "Sara Ahmed",
    kind: "What describes you best?",
    profileUrlAccount: "Link to your account",
    profileUrlBlog: "Link to your blog",
    profileUrlOther: "A link we can check",
    profileUrlPlaceholder: "https://",
    foundUs: "Where did you find us?",
    audience: "Audience size (optional)",
    country: "Country (optional)",
    countryPlaceholder: "Egypt",
    intendedUse: "What will you use it for? (optional)",
    pitch: "Anything else? (optional)",
    pitchPlaceholder: "A sentence or two about why Pro would help.",
    pitchCounter: "{count} of {max} characters",
    submit: "Send request",
    cancel: "Cancel",
    notChosen: "Choose one",
    // lifecycle
    accepted: "You're in — Pro is active until {date}. Enjoy it.",
    // option labels
    kinds: {
      person: "Just me",
      developer: "Developer",
      founder: "Founder",
      influencer: "Influencer / creator",
      blogger: "Blogger / writer",
      other: "Something else",
    },
    sources: {
      instagram: "Instagram",
      x: "X",
      reddit: "Reddit",
      tiktok: "TikTok",
      youtube: "YouTube",
      friend: "A friend told me",
      search: "Search engine",
      other: "Somewhere else",
    },
    audiences: {
      none: "No audience",
      under_1k: "Under 1,000",
      "1k_10k": "1,000 – 10,000",
      "10k_100k": "10,000 – 100,000",
      over_100k: "Over 100,000",
    },
    uses: {
      personal: "My own accounts",
      client_work: "Client work",
      content: "Content I publish",
      research: "Research",
    },
    errors: {
      nameInvalid: "Enter your name, between 2 and 80 characters.",
      kindInvalid: "Pick one of the options.",
      urlRequired: "Add a link so we can check your account.",
      urlInvalid: "That doesn't look like a web address. Include the full link.",
      sourceInvalid: "Pick where you found us.",
      audienceInvalid: "Pick one of the audience sizes.",
      countryInvalid: "That country name is too long.",
      useInvalid: "Pick one of the options.",
      pitchTooLong: "Keep it under 300 characters.",
      notEligible: "You can't request Pro right now.",
      alreadyPending: "You already have a request under review.",
      failed: "Something went wrong. Please try again.",
    },
  },
```

The `errors` map covers `ProRequestProblem` *and* `ProRequestBlock` *and* `"failed"` — exactly the union `ProRequestState.error` can hold, so Task 11's `problemText` bound makes tsc reject an untranslated code.

- [ ] **Step 2: Add the two `profile` keys to `en.ts`**

In the `profile` section, next to `upgrade`:

```ts
    askForPro: "Ask for Pro",
    proRequestPending: "Request under review · sent {date}",
```

`proUntil` already exists and is reused for the grant window.

- [ ] **Step 3: Add the `admin.proRequests` section to `en.ts`**

Inside `admin`, after `accessDenied` and before `sites`:

```ts
    proRequests: {
      navTitle: "Pro requests",
      queue: "Waiting for review",
      history: "Decided",
      emptyQueue: "Nothing waiting. All caught up.",
      accept: "Accept",
      refuse: "Refuse",
      accepted: "Accepted",
      refused: "Refused",
      sent: "Sent {date}",
      decided: "{status} by {who} on {date}",
      accountAge: "Account created {date}",
      grantWindow: "{start} → {end}",
      noLink: "No link given",
      // dashboard
      proUntilCol: "Pro until",
      indefinite: "No end date",
      overdueTitle: "These grants have ended",
      overdueBody:
        "Pro is still active for these accounts. Switch it off below when you're ready.",
      overdueEnded: "Ended {date}",
    },
```

Every key here is rendered by Task 13 or Task 14. `navTitle` does double duty as the stat-card label and the queue page's heading, so there is no separate `title`.

- [ ] **Step 4: Mirror every key in `ar.ts`**

Same shape, real Arabic. Do not leave English strings behind as placeholders.

```ts
  pro: {
    title: "طلب الاشتراك في Pro",
    intro:
      "عرِّفنا بنفسك وسنراجع الطلب يدويًا. الطلبات المقبولة تحصل على شهر مجاني من Pro.",
    fullName: "اسمك",
    fullNamePlaceholder: "سارة أحمد",
    kind: "ما الذي يصفك أكثر؟",
    profileUrlAccount: "رابط حسابك",
    profileUrlBlog: "رابط مدونتك",
    profileUrlOther: "رابط يمكننا مراجعته",
    profileUrlPlaceholder: "https://",
    foundUs: "كيف عرفت عنّا؟",
    audience: "حجم المتابعين (اختياري)",
    country: "البلد (اختياري)",
    countryPlaceholder: "مصر",
    intendedUse: "فيمَ ستستخدمه؟ (اختياري)",
    pitch: "شيء آخر تود إضافته؟ (اختياري)",
    pitchPlaceholder: "سطر أو سطران عن سبب حاجتك إلى Pro.",
    pitchCounter: "{count} من {max} حرفًا",
    submit: "إرسال الطلب",
    cancel: "إلغاء",
    notChosen: "اختر واحدًا",
    accepted: "تم قبولك — خطة Pro مفعّلة حتى {date}. نتمنى لك تجربة موفقة.",
    kinds: {
      person: "شخص عادي",
      developer: "مطوِّر",
      founder: "مؤسس شركة",
      influencer: "صانع محتوى / مؤثر",
      blogger: "مدوِّن / كاتب",
      other: "شيء آخر",
    },
    sources: {
      instagram: "إنستغرام",
      x: "إكس",
      reddit: "ريديت",
      tiktok: "تيك توك",
      youtube: "يوتيوب",
      friend: "أخبرني صديق",
      search: "محرك بحث",
      other: "مكان آخر",
    },
    audiences: {
      none: "لا يوجد متابعون",
      under_1k: "أقل من 1000",
      "1k_10k": "1000 – 10000",
      "10k_100k": "10000 – 100000",
      over_100k: "أكثر من 100000",
    },
    uses: {
      personal: "حساباتي الشخصية",
      client_work: "عمل لعملاء",
      content: "محتوى أنشره",
      research: "بحث ودراسة",
    },
    errors: {
      nameInvalid: "اكتب اسمك، بين حرفين و80 حرفًا.",
      kindInvalid: "اختر أحد الخيارات.",
      urlRequired: "أضف رابطًا حتى نتمكن من مراجعة حسابك.",
      urlInvalid: "هذا لا يبدو عنوان موقع صحيحًا. أضف الرابط كاملًا.",
      sourceInvalid: "اختر كيف عرفت عنّا.",
      audienceInvalid: "اختر أحد أحجام المتابعين.",
      countryInvalid: "اسم البلد طويل جدًا.",
      useInvalid: "اختر أحد الخيارات.",
      pitchTooLong: "اجعله أقل من 300 حرف.",
      notEligible: "لا يمكنك طلب Pro في الوقت الحالي.",
      alreadyPending: "لديك طلب قيد المراجعة بالفعل.",
      failed: "حدث خطأ ما. حاول مرة أخرى.",
    },
  },
```

- [ ] **Step 5: Mirror the `profile` and `admin` additions in `ar.ts`**

In `profile`:

```ts
    askForPro: "اطلب Pro",
    proRequestPending: "طلبك قيد المراجعة · أُرسل في {date}",
```

In `admin`:

```ts
    proRequests: {
      navTitle: "طلبات Pro",
      queue: "بانتظار المراجعة",
      history: "طلبات محسومة",
      emptyQueue: "لا شيء بالانتظار. كل الطلبات محسومة.",
      accept: "قبول",
      refuse: "رفض",
      accepted: "مقبول",
      refused: "مرفوض",
      sent: "أُرسل في {date}",
      decided: "{status} بواسطة {who} في {date}",
      accountAge: "أُنشئ الحساب في {date}",
      grantWindow: "{start} ← {end}",
      noLink: "لم يُقدَّم رابط",
      proUntilCol: "Pro حتى",
      indefinite: "بلا تاريخ انتهاء",
      overdueTitle: "هذه المنح انتهت",
      overdueBody:
        "خطة Pro لا تزال مفعّلة لهذه الحسابات. أوقفها من الأسفل عندما تكون جاهزًا.",
      overdueEnded: "انتهت في {date}",
    },
```

- [ ] **Step 6: Verify**

Run: `npx tsc --noEmit`
Expected: no output. (An error here names the exact key one dictionary is missing.)

- [ ] **Step 7: Commit**

```bash
git add src/i18n/dictionaries/en.ts src/i18n/dictionaries/ar.ts
git commit -m "feat: pro request strings in both dictionaries"
```

---

## Task 11: Profile UI — the ask button and the dialog

**Files:**
- Create: `src/app/(app)/profile/pro-problem-text.ts`
- Create: `src/app/(app)/profile/pro-request-dialog.tsx`
- Modify: `src/app/(app)/profile/plan-card.tsx`
- Modify: `src/app/(app)/profile/pro-soon-button.tsx`
- Modify: `src/app/(app)/profile/page.tsx`

**Interfaces:**
- Consumes: `submitProRequest` / `ProRequestState` (Task 7), `canRequestPro` (Task 4), `getLatestProRequest` (Task 5), the `pro` dictionary section (Task 10), the option arrays (Task 2).
- Produces: `<ProRequestDialog />` (no props beyond `locale`-free dictionary access via `useI18n`).

No unit test: this is a rendered form, and the suite has no DOM environment (`vitest.config.mts` sets `environment: "node"`). Adding jsdom for one component is a bigger change than this feature warrants; the behaviour underneath it is covered by Tasks 2, 4 and 7, and Task 15 walks the UI by hand.

- [ ] **Step 1: Write the error-code mapper**

Create `src/app/(app)/profile/pro-problem-text.ts`:

```ts
import type { Dictionary } from "@/i18n";

type ProErrors = Dictionary["pro"]["errors"];

/**
 * Dictionary text for a code returned by `submitProRequest`.
 *
 * Same shape and same reason as `admin/sites/problem-text.ts`: the `K extends
 * keyof ProErrors` bound makes tsc reject a new error code that has no
 * translation, and reading `state?.error` guards against `useFormState` handing
 * back undefined after a redeploy.
 */
export function proProblemText<K extends keyof ProErrors>(
  errors: ProErrors,
  code: K | undefined,
): string | null {
  return code ? errors[code] : null;
}
```

- [ ] **Step 2: Write the dialog shell**

Create `src/app/(app)/profile/pro-request-dialog.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { useFormState } from "react-dom";
import { AlertCircle } from "lucide-react";
import { submitProRequest, type ProRequestState } from "@/lib/pro/actions";
import {
  APPLICANT_KINDS,
  AUDIENCE_SIZES,
  FOUND_US_OPTIONS,
  INTENDED_USES,
  KINDS_NEEDING_URL,
  PITCH_MAX,
  type ApplicantKind,
} from "@/lib/pro/options";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";
import { proProblemText } from "./pro-problem-text";

/** Native select styled like the studio page's — the project has no shadcn select. */
const SELECT_CLASS =
  "h-9 w-full rounded-[8px] border border-border bg-background px-2 text-sm";

/**
 * The Pro application form, in a dialog on /profile.
 *
 * The profile-URL field appears only for the roles that must supply one, and its
 * label names what is wanted ("Link to your blog" for a blogger), because a
 * generic "URL" field is what makes people paste the wrong thing. The dialog
 * closes itself on success; the plan card behind it re-renders as "under review"
 * because the action revalidates /profile.
 */
export function ProRequestDialog() {
  const { dict } = useI18n();
  const t = dict.pro;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ApplicantKind>("person");
  const [pitchLength, setPitchLength] = useState(0);
  const [state, formAction] = useFormState<ProRequestState, FormData>(
    submitProRequest,
    {},
  );

  useEffect(() => {
    if (state?.sent) setOpen(false);
  }, [state]);

  const needsUrl = KINDS_NEEDING_URL.includes(kind);
  const urlLabel =
    kind === "blogger"
      ? t.profileUrlBlog
      : kind === "influencer"
        ? t.profileUrlAccount
        : t.profileUrlOther;
  const error = proProblemText(t.errors, state?.error);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button">{dict.profile.askForPro}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.intro}</DialogDescription>
        </DialogHeader>
        {/* form body — Step 3 */}
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Write the form body**

Replace the `{/* form body — Step 3 */}` comment with:

```tsx
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="full_name">{t.fullName}</Label>
            <Input
              id="full_name"
              name="full_name"
              placeholder={t.fullNamePlaceholder}
              maxLength={80}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="applicant_kind">{t.kind}</Label>
            <select
              id="applicant_kind"
              name="applicant_kind"
              className={SELECT_CLASS}
              value={kind}
              onChange={(e) => setKind(e.target.value as ApplicantKind)}
            >
              {APPLICANT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t.kinds[k]}
                </option>
              ))}
            </select>
          </div>

          {needsUrl && (
            <div className="space-y-2">
              <Label htmlFor="profile_url">{urlLabel}</Label>
              <Input
                id="profile_url"
                name="profile_url"
                dir="ltr"
                placeholder={t.profileUrlPlaceholder}
                required
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="found_us_on">{t.foundUs}</Label>
            <select
              id="found_us_on"
              name="found_us_on"
              className={SELECT_CLASS}
              defaultValue=""
              required
            >
              <option value="" disabled>
                {t.notChosen}
              </option>
              {FOUND_US_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {t.sources[s]}
                </option>
              ))}
            </select>
          </div>
```

Continue in the same form:

```tsx
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="audience_size">{t.audience}</Label>
              <select
                id="audience_size"
                name="audience_size"
                className={SELECT_CLASS}
                defaultValue=""
              >
                <option value="">—</option>
                {AUDIENCE_SIZES.map((a) => (
                  <option key={a} value={a}>
                    {t.audiences[a]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="country">{t.country}</Label>
              <Input
                id="country"
                name="country"
                placeholder={t.countryPlaceholder}
                maxLength={56}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="intended_use">{t.intendedUse}</Label>
            <select
              id="intended_use"
              name="intended_use"
              className={SELECT_CLASS}
              defaultValue=""
            >
              <option value="">—</option>
              {INTENDED_USES.map((u) => (
                <option key={u} value={u}>
                  {t.uses[u]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="pitch">{t.pitch}</Label>
            <textarea
              id="pitch"
              name="pitch"
              rows={3}
              maxLength={PITCH_MAX}
              placeholder={t.pitchPlaceholder}
              onChange={(e) => setPitchLength(e.target.value.length)}
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {interpolate(t.pitchCounter, {
                count: pitchLength,
                max: PITCH_MAX,
              })}
            </p>
          </div>

          {error && (
            <p className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {t.cancel}
            </Button>
            <PendingButton label={t.submit} />
          </div>
        </form>
```

The empty option on the optional selects submits `""`, which the validator collapses to null — that is why "not answered" and "answered blank" stay distinguishable in the queue. `found_us_on` uses a `disabled` placeholder plus `required` instead, so the browser blocks submission before the server has to say `sourceInvalid`.

- [ ] **Step 4: Add the states to the plan card**

In `src/app/(app)/profile/plan-card.tsx`, extend the props and imports:

```tsx
import type { AppUser, ProRequest } from "@/lib/types";
import { canRequestPro } from "@/lib/pro/guards";
import { ProRequestDialog } from "./pro-request-dialog";
```

```tsx
export function PlanCard({
  user,
  dict,
  locale,
  latestRequest,
}: {
  user: AppUser;
  dict: Dictionary["profile"];
  locale: string;
  latestRequest: ProRequest | null;
}) {
```

Add these two derived values next to `renews`:

```tsx
  // A manual grant has no current_period_end (the Stripe webhook owns that), so
  // the Pro line reads from the grant window when there is one.
  const grantEnds = user.pro_grant_ends_at
    ? formatDate(user.pro_grant_ends_at, locale)
    : "";
  const askBlocked = canRequestPro(user, latestRequest);
  const pendingSince =
    latestRequest?.status === "pending"
      ? formatDate(latestRequest.created_at, locale)
      : "";
```

- [ ] **Step 5: Render the new states**

In the `user.is_pro` branch (the one that shows `renewsOn`), show the grant window when there is one:

```tsx
            <p className="text-sm text-muted-foreground">
              {grantEnds
                ? interpolate(t.proUntil, { date: grantEnds })
                : renews
                  ? interpolate(t.renewsOn, { date: renews })
                  : t.proActive}
            </p>
```

In the final (free-user) branch, after the existing price paragraph, replace the single button with:

```tsx
            <div className="flex flex-wrap items-center gap-2">
              {/* "Ask for Pro" is the primary path while checkout is off; the
                  upgrade button stays as a secondary that says "coming soon". */}
              {askBlocked === null && <ProRequestDialog />}
              {PRO_CHECKOUT_ENABLED ? (
                <form action={startCheckout}>
                  <PendingButton label={t.upgrade} />
                </form>
              ) : (
                <ProSoonButton
                  label={t.upgrade}
                  message={t.proComingSoon}
                  variant={askBlocked === null ? "outline" : "default"}
                />
              )}
            </div>
            {pendingSince && (
              <p className="text-sm text-muted-foreground">
                {interpolate(t.proRequestPending, { date: pendingSince })}
              </p>
            )}
```

- [ ] **Step 6: Let `ProSoonButton` take a variant**

`src/app/(app)/profile/pro-soon-button.tsx` currently hard-codes the default style; it becomes the secondary action once the ask button is present:

```tsx
export function ProSoonButton({
  label,
  message,
  variant = "default",
}: {
  label: string;
  message: string;
  variant?: "default" | "outline";
}) {
  return (
    <Button type="button" variant={variant} onClick={() => toast(message)}>
      {label}
    </Button>
  );
}
```

- [ ] **Step 7: Fetch the request on the profile page**

In `src/app/(app)/profile/page.tsx`:

```tsx
import { getDb } from "@/lib/db";
```

```tsx
  const invoices = await listInvoices(user);
  const isSuperadmin = user.role === "superadmin";
  // The plan card needs to know about any open application. One query, and only
  // for a user who could have one.
  const latestRequest = isSuperadmin
    ? null
    : await getDb().getLatestProRequest(user.id);
```

```tsx
      <PlanCard
        user={user}
        dict={dict.profile}
        locale={locale}
        latestRequest={latestRequest}
      />
```

- [ ] **Step 8: Verify**

Run: `npx tsc --noEmit`
Expected: no output.

Run: `npm test`
Expected: all pass.

Run the dev server and open `/profile` as a non-Pro user. Expected: price, "Ask for Pro" (primary), "Upgrade to Pro" (outline). Submitting the form closes the dialog and the card reads "Request under review · sent <today>" with no ask button. Choose "Blogger" in the dialog and the blog-link field appears; choose "Developer" and it disappears.

- [ ] **Step 9: Commit**

```bash
git add "src/app/(app)/profile/pro-problem-text.ts" "src/app/(app)/profile/pro-request-dialog.tsx" "src/app/(app)/profile/plan-card.tsx" "src/app/(app)/profile/page.tsx" "src/app/(app)/profile/pro-soon-button.tsx"
git commit -m "feat: ask for pro form on the profile page"
```

---

## Task 12: The accept notice

**Files:**
- Create: `src/components/feedback/pro-notice-toast.tsx`
- Modify: `src/app/(app)/layout.tsx`

**Interfaces:**
- Consumes: `acknowledgeProNotice()` (Task 7), `user.pro_notice_pending` / `user.pro_grant_ends_at` (Task 1), `dict.pro.accepted` (Task 10).
- Produces: `<ProNoticeToast until={string | null} />`.

The notice fires on the next page load anywhere in the app group, not only on `/profile`, because the user may sign in and land on `/` or `/history`. `AppLayout` already resolves the session for the navbar, so the check is a field test on data in hand — no extra query on any route.

- [ ] **Step 1: Write the toast component**

Create `src/components/feedback/pro-notice-toast.tsx`:

```tsx
"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { acknowledgeProNotice } from "@/lib/pro/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";

/**
 * Announces an accepted Pro application exactly once.
 *
 * The "once" is enforced on the server: `acknowledgeProNotice` clears
 * `pro_notice_pending`, so the layout stops rendering this component on the next
 * request. The ref only stops a double fire within one mount (React strict mode
 * runs effects twice in development).
 */
export function ProNoticeToast({ until }: { until: string | null }) {
  const { dict, locale } = useI18n();
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    const date = until ? formatDate(until, locale) : "";
    toast.success(interpolate(dict.pro.accepted, { date }));
    // Fire-and-forget: if the clear fails the user simply sees the toast again,
    // which is a better failure than swallowing the news.
    void acknowledgeProNotice();
  }, [until, dict, locale]);

  return null;
}
```

- [ ] **Step 2: Render it from the app layout**

In `src/app/(app)/layout.tsx`, import and render inside the shell:

```tsx
import { ProNoticeToast } from "@/components/feedback/pro-notice-toast";
```

```tsx
  return (
    <div className="flex min-h-[100dvh] flex-col">
      {user?.pro_notice_pending && (
        <ProNoticeToast until={user.pro_grant_ends_at} />
      )}
      {user ? <Navbar user={user} /> : <PublicNav />}
```

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit`
Expected: no output.

Run: `npm test`
Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add "src/components/feedback/pro-notice-toast.tsx" "src/app/(app)/layout.tsx"
git commit -m "feat: one-time toast when a pro request is accepted"
```

---

## Task 13: The admin review queue

**Files:**
- Create: `src/app/(app)/admin/pro-requests/page.tsx`
- Create: `src/app/(app)/admin/pro-requests/request-card.tsx`

**Interfaces:**
- Consumes: `listProRequests` (Task 5), `acceptProRequest` / `refuseProRequest` (Task 8), `dict.admin.proRequests` (Task 10), `getDb().getUserById`.
- Produces: nothing later tasks depend on, except the route `/admin/pro-requests` that Task 14's stat card links to.

- [ ] **Step 1: Write the request card**

Create `src/app/(app)/admin/pro-requests/request-card.tsx`:

```tsx
import type { Dictionary } from "@/i18n";
import type { AppUser, ProRequest } from "@/lib/types";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";
import { acceptProRequest, refuseProRequest } from "@/lib/pro/admin-actions";
import { Card, CardContent } from "@/components/ui/card";
import { PendingButton } from "@/app/(app)/admin/sites/pending-button";

/** One answer, or an em dash when the applicant skipped an optional field. */
function Answer({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm">{value?.trim() ? value : "—"}</dd>
    </div>
  );
}

export function RequestCard({
  request,
  applicant,
  decidedBy,
  dict,
  locale,
}: {
  request: ProRequest;
  applicant: AppUser | null;
  decidedBy: AppUser | null;
  dict: Dictionary;
  locale: string;
}) {
  const t = dict.admin.proRequests;
  const p = dict.pro;
  const pending = request.status === "pending";
  const kindLabel =
    p.kinds[request.applicant_kind as keyof typeof p.kinds] ??
    request.applicant_kind;
  const sourceLabel =
    p.sources[request.found_us_on as keyof typeof p.sources] ??
    request.found_us_on;
  const audienceLabel = request.audience_size
    ? (p.audiences[request.audience_size as keyof typeof p.audiences] ??
      request.audience_size)
    : null;
  const useLabel = request.intended_use
    ? (p.uses[request.intended_use as keyof typeof p.uses] ??
      request.intended_use)
    : null;

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-medium">{request.full_name}</p>
            <p className="text-sm text-muted-foreground">
              {applicant?.email ?? "—"}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {interpolate(t.sent, { date: formatDate(request.created_at, locale) })}
          </p>
        </div>
        {/* answers + actions — Step 2 */}
      </CardContent>
    </Card>
  );
}
```

The `?? request.applicant_kind` fallbacks exist because the stored answers are
`string`, not the union (Task 1): a row written before an option was renamed
still renders something instead of `undefined`.

- [ ] **Step 2: Write the answers grid and the buttons**

Replace `{/* answers + actions — Step 2 */}` with:

```tsx
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Answer label={p.kind} value={kindLabel} />
          <Answer label={p.foundUs} value={sourceLabel} />
          <Answer label={p.audience} value={audienceLabel} />
          <Answer label={p.country} value={request.country} />
          <Answer label={p.intendedUse} value={useLabel} />
          <Answer
            label={t.accountAge}
            value={
              applicant
                ? formatDate(applicant.created_at, locale)
                : null
            }
          />
        </dl>

        {request.profile_url ? (
          <a
            href={request.profile_url}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="block truncate text-sm text-primary underline"
          >
            {request.profile_url}
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">{t.noLink}</p>
        )}

        {request.pitch && (
          <p className="whitespace-pre-wrap rounded-[8px] bg-muted p-3 text-sm">
            {request.pitch}
          </p>
        )}

        {pending ? (
          <div className="flex flex-wrap gap-2">
            <form
              action={async () => {
                "use server";
                await acceptProRequest(request.id);
              }}
            >
              <PendingButton label={t.accept} />
            </form>
            <form
              action={async () => {
                "use server";
                await refuseProRequest(request.id);
              }}
            >
              <PendingButton label={t.refuse} variant="outline" />
            </form>
          </div>
        ) : (
          <div className="space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
            <p>
              {interpolate(t.decided, {
                status: request.status === "accepted" ? t.accepted : t.refused,
                who: decidedBy?.email ?? "—",
                date: request.decided_at
                  ? formatDate(request.decided_at, locale)
                  : "—",
              })}
            </p>
            {request.grant_starts_at && request.grant_ends_at && (
              <p>
                {interpolate(t.grantWindow, {
                  start: formatDate(request.grant_starts_at, locale),
                  end: formatDate(request.grant_ends_at, locale),
                })}
              </p>
            )}
          </div>
        )}
```

The inline `"use server"` closures bind the request id without a hidden input. `RequestCard` is a server component, so this is legal and keeps the id off the wire. (`ProToggle` next door solves the same problem differently — it is a client component that takes `userId` as a prop — because it needs optimistic UI. These buttons don't.)

- [ ] **Step 3: Write the page**

Create `src/app/(app)/admin/pro-requests/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import type { AppUser } from "@/lib/types";
import { BackButton } from "@/components/layout/back-button";
import { RequestCard } from "./request-card";

export const dynamic = "force-dynamic";

export default async function ProRequestsPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "superadmin") redirect("/");

  const { dict, locale } = getServerI18n();
  const t = dict.admin.proRequests;
  const db = getDb();
  const all = await db.listProRequests();

  // listProRequests is newest-first like every other list method. The queue is
  // reversed so the longest wait is at the top; history keeps newest-first.
  const pending = all.filter((r) => r.status === "pending").reverse();
  const decided = all.filter((r) => r.status !== "pending");

  // One lookup per distinct user across both lists, so a card can show the
  // applicant's email and who decided it.
  const ids = new Set<string>();
  for (const r of all) {
    ids.add(r.user_id);
    if (r.decided_by) ids.add(r.decided_by);
  }
  const people = new Map<string, AppUser>();
  await Promise.all(
    [...ids].map(async (id) => {
      const found = await db.getUserById(id);
      if (found) people.set(id, found);
    }),
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-12">
      <BackButton href="/admin" />
      <h1 className="text-2xl font-semibold tracking-tight">{t.navTitle}</h1>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">{t.queue}</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.emptyQueue}</p>
        ) : (
          pending.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              applicant={people.get(r.user_id) ?? null}
              decidedBy={null}
              dict={dict}
              locale={locale}
            />
          ))
        )}
      </section>

      {decided.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">
            {t.history}
          </h2>
          {decided.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              applicant={people.get(r.user_id) ?? null}
              decidedBy={r.decided_by ? (people.get(r.decided_by) ?? null) : null}
              dict={dict}
              locale={locale}
            />
          ))}
        </section>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Check the method names you just used**

`getUserById` exists on the `Database` contract (`src/lib/db/index.ts:109`) and `BackButton` takes `href`. Both are confirmed — no lookup needed. If a later refactor removes `getUserById`, replace the `people` map with one `listUsers()` call indexed in memory rather than adding a new DB method.

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit`
Expected: no output. Every dictionary key this page reads was added in Task 10; an error here means one of them is spelled differently.

Run: `npm test`
Expected: all pass.

Open `/admin/pro-requests` as the superadmin. Expected: the seeded pending request from `jane@example.com` with every answer, her blog link as a real link, and Accept / Refuse buttons. (The mock seeds jane as already Pro; accepting her is still a valid smoke test of the write path.)

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/admin/pro-requests"
git commit -m "feat: admin review queue for pro requests"
```

---

## Task 14: Admin dashboard — the overdue banner and the Pro window

**Files:**
- Create: `src/app/(app)/admin/overdue-banner.tsx`
- Modify: `src/app/(app)/admin/page.tsx`

**Interfaces:**
- Consumes: `overdueGrants` (Task 9), `countPendingProRequests` (Task 5), `dict.admin.proRequests` (Task 10).
- Produces: nothing.

This is the whole expiry mechanism. There is no job; the banner is what makes an
expired grant visible, and the superadmin's existing Pro toggle is what ends it.

- [ ] **Step 1: Write the banner**

Create `src/app/(app)/admin/overdue-banner.tsx`:

```tsx
import { AlertTriangle } from "lucide-react";
import type { AppUser } from "@/lib/types";
import type { Dictionary } from "@/i18n";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";

/**
 * Lists users whose granted month has run out but who still have Pro.
 *
 * Renders nothing when the list is empty, so it costs no vertical space on a
 * normal admin visit. The list is computed by `overdueGrants` from the users the
 * page already fetched — this component only formats it.
 */
export function OverdueBanner({
  users,
  dict,
  locale,
}: {
  users: AppUser[];
  dict: Dictionary["admin"]["proRequests"];
  locale: string;
}) {
  if (users.length === 0) return null;

  return (
    <div className="mb-8 rounded-[12px] border border-[hsl(var(--risk-high)/0.4)] bg-[hsl(var(--risk-high)/0.08)] p-4">
      <p className="flex items-center gap-2 font-medium text-[hsl(var(--risk-high))]">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {dict.overdueTitle}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{dict.overdueBody}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap gap-x-2">
            <span className="truncate font-medium">{u.email}</span>
            <span className="text-muted-foreground">
              {interpolate(dict.overdueEnded, {
                date: u.pro_grant_ends_at
                  ? formatDate(u.pro_grant_ends_at, locale)
                  : "—",
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: Wire it into the dashboard**

In `src/app/(app)/admin/page.tsx`, add the imports:

```tsx
import { Inbox } from "lucide-react";
import { overdueGrants } from "@/lib/admin/overdue";
import { OverdueBanner } from "./overdue-banner";
```

`getServerI18n()` is currently destructured as `const { dict } = getServerI18n();`. The banner and the new column format dates, so take the locale too:

```tsx
  const { dict, locale } = getServerI18n();
```

Add the pending count to the existing `Promise.all` and compute the overdue list:

```tsx
  const [users, scans, settings, pendingRequests] = await Promise.all([
    db.listUsers(),
    db.listAllScans(),
    db.getAdminSettings(),
    db.countPendingProRequests(),
  ]);

  const proUsers = users.filter((u) => u.is_pro).length;
  const overdue = overdueGrants(users);
```

- [ ] **Step 3: Render the banner and the fourth stat card**

Directly after `<BackButton href="/" />` and the title block, before the stats grid:

```tsx
      <OverdueBanner
        users={overdue}
        dict={dict.admin.proRequests}
        locale={locale}
      />
```

Change the stats grid to four columns and add the card. `StatCard` has no link
prop, so the request card is wrapped in a `Link` — the whole card becomes the
target, which is the behaviour you want on a queue counter:

```tsx
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Users className="h-5 w-5" />}
          label={dict.admin.totalUsers}
          value={users.length}
        />
        <StatCard
          icon={<FileText className="h-5 w-5" />}
          label={dict.admin.totalScans}
          value={scans.length}
        />
        <StatCard
          icon={<Crown className="h-5 w-5" />}
          label={dict.admin.proUsers}
          value={proUsers}
        />
        <Link
          href="/admin/pro-requests"
          className="rounded-[12px] transition-opacity hover:opacity-80"
        >
          <StatCard
            icon={<Inbox className="h-5 w-5" />}
            label={dict.admin.proRequests.navTitle}
            value={pendingRequests}
          />
        </Link>
      </div>
```

- [ ] **Step 4: Add the "Pro until" column**

In the users table `<thead>`, after the `proCol` header:

```tsx
                  <th className="px-6 py-3 text-end font-medium">
                    {dict.admin.proRequests.proUntilCol}
                  </th>
```

And in the row body, after the `ProToggle` cell:

```tsx
                      <td className="px-6 py-3 text-end text-xs text-muted-foreground">
                        {/* Blank for a user who is not Pro; "indefinite" for Pro
                            granted straight from the toggle, which has no window. */}
                        {!u.is_pro
                          ? ""
                          : u.pro_grant_ends_at
                            ? formatDate(u.pro_grant_ends_at, locale)
                            : dict.admin.proRequests.indefinite}
                      </td>
```

Add `formatDate` to the existing `@/lib/utils` import (the file already imports `prettyDomain` from there):

```tsx
import { prettyDomain, formatDate } from "@/lib/utils";
```

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit`
Expected: no output.

Run: `npm test`
Expected: all pass.

Open `/admin`. Expected: a red banner naming `jane@example.com` with the date her grant ended (Task 1 seeds her window in the past for exactly this), four stat cards with "Pro requests: 1" linking to the queue, and a "Pro until" column showing her end date. Toggle her Pro off: the banner disappears and the column goes blank, because Task 9 made `setUserPro` clear the window on revoke.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/admin/overdue-banner.tsx" "src/app/(app)/admin/page.tsx"
git commit -m "feat: overdue grant banner and pro window on the admin dashboard"
```

---

## Task 15: Full verification

**Files:** none — this task only runs things and fixes what it finds.

- [ ] **Step 1: Static checks**

Run: `npx tsc --noEmit`
Expected: no output.

Run: `npm run lint`
Expected: no errors. Fix anything reported; do not silence a rule.

Run: `npm test`
Expected: every test passes, including the seven new files (`lib/pro/validate.test.ts`, `lib/pro/grant.test.ts`, `lib/pro/guards.test.ts`, `lib/pro/actions.test.ts`, `lib/pro/admin-actions.test.ts`, `lib/admin/overdue.test.ts`, `lib/db/mock-pro-requests.test.ts`).

Run: `npm run build`
Expected: success. A server/client boundary mistake in Task 11 or 13 shows up
here rather than in tsc.

- [ ] **Step 2: Walk the happy path**

With the mock backend (no Supabase env), `npm run dev`, then as `demo@example.com` (free):

1. `/profile` → price, "Ask for Pro" primary, "Upgrade to Pro" outline. The outline button toasts "coming soon" and does not hit Stripe.
2. Open the dialog. Choose "Influencer" → an account-link field appears labelled for an account. Choose "Blogger" → the label names a blog. Choose "Developer" → the field disappears.
3. Submit with a 1-character name → the name error renders in the dialog and the dialog stays open.
4. Submit with `javascript:alert(1)` as the URL → the URL error renders.
5. Submit valid answers → the dialog closes, the card reads "Request under review · sent <today>", and the ask button is gone.
6. Reload → still "under review". Re-opening the ask path is impossible because the button is not rendered.

- [ ] **Step 3: Walk the decision path**

As the superadmin:

7. `/admin` → "Pro requests" shows 2 (jane's seed plus demo's). Click it.
8. The queue is oldest-first, so jane's seeded request is above demo's.
9. Accept demo's request. The queue entry moves to history with who decided it and the one-month window.
10. `/admin` → demo appears in the users table with a "Pro until" date one month out, and is *not* in the overdue banner.

Back as `demo@example.com`:

11. Any page in the app group → one toast, "You're in — Pro is active until <date>".
12. Reload → **no** toast. The flag was cleared server-side.
13. `/profile` → "Pro until <date>", no cancel/billing-portal buttons hitting a non-existent subscription. Confirm the invoices card is empty rather than erroring.
14. Run a scan → it is not credit-limited, confirming `is_pro` is genuinely the gate.

- [ ] **Step 4: Walk the refusal path**

15. Superadmin: refuse jane's seeded request.
16. As jane: no toast, no message, no mention of the refusal. Because the mock seeds jane as Pro she will not see the ask button; to check the re-apply rule, refuse demo's *next* request instead, or flip jane's Pro off first — the rule under test is "refused → ask button returns", and `guards.test.ts` already covers it directly.

- [ ] **Step 5: Check the Stripe columns are untouched**

Run: `grep -rn "subscription_status\|current_period_end\|cancel_at_period_end" src/lib/pro/`
Expected: no matches. A manual grant must never write a column the webhook owns.

- [ ] **Step 6: Check both languages**

Switch the locale to Arabic. Expected: the dialog, the queue, the banner and the plan-card lines are all Arabic with no English leaking through, and the dialog's layout mirrors correctly (the URL and country inputs stay `dir="ltr"` for their content while sitting in an RTL form).

- [ ] **Step 7: Apply the migration to the real database**

If it was not already done in Task 1: run `supabase/migrations/0008_pro_requests.sql` in the Supabase SQL editor. Then, with real env set, repeat Steps 2 and 3 against Supabase — the mock and PostgREST backends have separate implementations of all six methods and only this exercises the second one. Confirm specifically that a second pending request is rejected as `alreadyPending` (the partial unique index, not the application check).

- [ ] **Step 8: Commit anything the verification fixed**

```bash
git add -A
git commit -m "fix: issues found verifying the pro request flow"
```

If nothing needed fixing, skip the commit rather than making an empty one.








