# Pro Requests (Manual Pro Approval) — Design

**Date:** 2026-08-31
**Status:** Approved

## Purpose

Self-serve Stripe checkout is paused (`PRO_CHECKOUT_ENABLED = false`), so there
is currently no way for a user to obtain Pro other than the superadmin toggling
it by hand in `/admin`. This adds the missing middle: a user applies for Pro
through a short form, the superadmin reviews the application in the admin panel
and accepts or refuses it, and an accepted applicant gets one month of Pro.

Non-goals: payment of any kind, automatic revocation when the month ends
(deliberately manual — see "Accepted consequences"), refusal reasons shown to
the applicant, email notification, and any change to how Pro access itself is
enforced.

## Decisions already taken

These were settled during brainstorming and are not open questions:

1. **Form scope — full profile.** Name, role, conditional profile URL, referral
   source, audience size, country, intended use, and a short pitch.
2. **Grant expiry — manual.** No cron, no expire-on-read. The admin panel shows
   the grant window and raises an alert when a grant has run out; the superadmin
   revokes Pro with the existing toggle.
3. **Accept notice — one-time toast** on the applicant's next page load, plus a
   permanent "Pro until &lt;date&gt;" line on the plan card.
4. **Both buttons stay** on the plan card while checkout is off: "Ask for Pro"
   is the primary action, and the existing "Upgrade to Pro" button remains as a
   secondary that shows the coming-soon toast.
5. **The form is a dialog** on `/profile`, not a separate route.

## Constraints discovered in the codebase

- **`is_pro` is the only access gate.** Credits (`lib/analysis/credits.ts`),
  scan limits, `/api/me`, and the Chrome extension all read `is_pro` and
  nothing else. A grant therefore sets `is_pro` and adds metadata beside it; it
  must not invent a second notion of "has Pro".
- **The Stripe webhook owns `subscription_status`, `current_period_end` and
  `cancel_at_period_end`** (`app/api/stripe/webhook/route.ts`). Manual grants
  must not borrow those columns, or the first real subscription event would
  overwrite a grant — and `listInvoices` / the billing portal would start
  reporting on a subscription that does not exist.
- **RLS pattern.** `content_packs` (migration 0007) enables row level security
  with no policies at all, because every access path is a server action running
  under the service role. `pro_requests` follows this exactly.

## Data model

### Migration `0008_pro_requests.sql`

```sql
create table if not exists public.pro_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.users(id) on delete cascade,
  status         text not null default 'pending'
                 check (status in ('pending','accepted','refused')),

  -- applicant answers
  full_name      text not null,
  applicant_kind text not null,   -- person|developer|founder|influencer|blogger|other
  profile_url    text,            -- required for influencer|blogger|other
  found_us_on    text not null,   -- instagram|x|reddit|tiktok|youtube|friend|search|other
  audience_size  text,            -- none|under_1k|1k_10k|10k_100k|over_100k
  country        text,
  intended_use   text,            -- personal|client_work|content|research
  pitch          text,            -- <= 300 chars

  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  decided_by     uuid references public.users(id) on delete set null,
  grant_starts_at timestamptz,
  grant_ends_at   timestamptz
);

-- The real enforcement of "one open request per user": survives double-clicks,
-- two tabs, and a stale UI in a way an application-level check cannot.
create unique index if not exists pro_requests_one_pending
  on public.pro_requests (user_id) where status = 'pending';

create index if not exists pro_requests_status_idx
  on public.pro_requests (status, created_at desc);

alter table public.pro_requests enable row level security;
-- No policies: service role only, like content_packs.

alter table public.users
  add column if not exists pro_granted_at     timestamptz,
  add column if not exists pro_grant_ends_at  timestamptz,
  add column if not exists pro_notice_pending boolean not null default false;
```

### Why three columns on `users`

- `pro_granted_at` / `pro_grant_ends_at` — the window the admin panel displays
  and the overdue alert tests. Both stay null for Pro granted directly through
  the existing toggle, which remains indefinite exactly as it behaves today.
  Storing the window here rather than joining the accepted request keeps
  `listUsers()` a single query, which is what the overdue alert is computed from.
- `pro_notice_pending` — set when a request is accepted, cleared once the toast
  has been shown. Because it rides on the user row the app already loads for
  every request, the accept notice costs zero extra queries per page.

### TypeScript types (`src/lib/types.ts`)

`AppUser` gains the three fields above. New exported types: `ProRequest`,
`ProRequestStatus`, `ApplicantKind`, `FoundUsOn`, `AudienceSize`, `IntendedUse`.
The enum-ish types are string unions with a companion `const` array each, so the
form options, the validator, and the i18n label maps all read from one source.

## Request lifecycle

| User state | Plan card shows |
|---|---|
| No request, not Pro | Price · "Upgrade to Pro" (coming-soon toast) · **"Ask for Pro"** |
| Pending request | "Request under review · sent {date}" — no ask button |
| Accepted | "Pro until {date}" + one-time toast on next page load |
| Refused | Back to "Ask for Pro", with no mention of the refusal |

Rules:

- A refused applicant may re-apply immediately. No cooldown, by decision. If
  this is abused, requiring N days since the last refusal is a single added
  clause in `canRequestPro`.
- A refusal is silent: no toast, no email, no status text. The applicant simply
  sees the ask button again.
- Accepting is what grants Pro. Refusing writes only to the request row and
  never touches the user.
- Superadmins never see the ask button (they already have unlimited access).

### Guards

`submitProRequest` re-checks all three server-side, because the dialog can be
stale or bypassed entirely:

1. Signed in (`requireSession`).
2. Not already Pro and not superadmin.
3. No `pending` request for this user.

A race that slips past check 3 is caught by `pro_requests_one_pending`; the
unique-violation is translated to the same `alreadyPending` error code rather
than surfacing as a 500.

## Validation (`src/lib/pro/validate.ts`)

A pure function returning an error code or null, mirroring
`lib/auth/errors.ts` and the admin site forms so the UI can render messages
through the existing `problemText` pattern.

| Field | Rule | Error code |
|---|---|---|
| `full_name` | trimmed, 2–80 chars | `nameInvalid` |
| `applicant_kind` | one of the six | `kindInvalid` |
| `profile_url` | required when kind is influencer/blogger/other; must parse as `http(s)` with a dotted host | `urlRequired`, `urlInvalid` |
| `found_us_on` | one of the eight | `sourceInvalid` |
| `audience_size` | optional; if present, one of the five | `audienceInvalid` |
| `country` | optional; trimmed, ≤ 56 chars | `countryInvalid` |
| `intended_use` | optional; if present, one of the four | `useInvalid` |
| `pitch` | optional; trimmed, ≤ 300 chars | `pitchTooLong` |

Every stored string is trimmed; empty optionals are stored as null, not `""`,
so the admin queue can distinguish "not answered" from "answered blank".

## User-facing flow

**`src/app/(app)/profile/pro-request-dialog.tsx`** (client) — the form inside
the existing `ui/dialog`. The profile-URL field is rendered only when the
selected role requires it, and its label names what is wanted ("Link to your
account" for an influencer, "Link to your blog" for a blogger). Submit runs
through `useFormState` (React 18 / Next 14 — the app has no `useActionState`),
showing field errors in place and closing the dialog on success. The four
dropdowns are native `<select>` elements styled like the studio page's, since
the project has no shadcn select component and this feature does not need one.

**`src/lib/pro/actions.ts`** — `submitProRequest(prev, formData)`. Validates,
re-checks the guards, inserts the row, `revalidatePath("/profile")`.

**`src/app/(app)/profile/plan-card.tsx`** — gains the pending/ask states from
the lifecycle table. It needs to know about any open request, so
`ProfilePage` fetches `getLatestProRequest(user.id)` and passes it down.

**Accept notice.** `src/app/(app)/layout.tsx` already resolves the session for
its own guard. When `user.pro_notice_pending` is true it renders
`<ProNoticeToast until={user.pro_grant_ends_at} />`: a client component that
fires one `sonner` toast and then calls `acknowledgeProNotice()`, a server
action that clears the flag. This is why the flag lives on the user row — the
check is a field test on data already in hand, on every route, with no query.

## Admin flow

**`/admin/pro-requests`** (new page, superadmin-gated the same way `/admin` is):

- The pending queue is ordered oldest first, so the longest wait is at the top.
  (`listProRequests` returns newest first, matching every other list method in
  the contract; the page reverses the pending slice.) Each card shows every
  answer, the applicant's email and account age, and the profile URL as a real
  link (`target="_blank"`, `rel="noopener noreferrer"`) so the check is one click.
- Accept and Refuse buttons per card, using the existing `PendingButton` so a
  double submit is impossible while the action is in flight.
- Below, the decided history (accepted and refused), with who decided and when.

**`acceptProRequest(id)`** — `requireSuperadmin`, then in order: set the request
to `accepted` with `decided_at`, `decided_by`, `grant_starts_at = now`,
`grant_ends_at = addOneMonth(now)`; then set the user's `is_pro = true`,
`pro_granted_at`, `pro_grant_ends_at`, `pro_notice_pending = true`. Refuses to
act on a request that is not `pending`, so a stale page cannot re-grant.

**`refuseProRequest(id)`** — `requireSuperadmin`, sets `refused` +
`decided_at` + `decided_by`. Nothing else.

**`addOneMonth`** (`src/lib/pro/grant.ts`) — same day next month, clamped to
that month's last day. Naive `setMonth` turns 31 January into 3 March; this
returns 28 February instead. Unit-tested against month-end and leap-year dates.

### Admin dashboard additions

- A fourth stat card, "Pro requests", showing the pending count and linking to
  the queue.
- **Overdue-grant alert** — the piece that replaces automatic expiry. Any user
  with `is_pro === true` and `pro_grant_ends_at` in the past is listed in a
  banner at the top of `/admin`: name, email, and the date the grant ended.
  Computed from the `listUsers()` result already fetched, so it costs nothing.
- The users table gains a "Pro until" column rendering the grant window, blank
  for indefinite manual Pro.
- **Toggling Pro off clears `pro_granted_at`, `pro_grant_ends_at` and
  `pro_notice_pending`.** This is what removes a user from the overdue banner,
  so `setUserPro` must clear the window rather than only flipping `is_pro`.

## Database interface

Added to the `Database` contract and implemented in **both** backends
(`lib/db/supabase.ts` and `lib/db/mock.ts`), so the feature works with no
Supabase project attached:

```ts
createProRequest(input: ProRequestInput): Promise<ProRequest>;
/** The user's most recent request, whatever its status. Drives the plan card. */
getLatestProRequest(userId: string): Promise<ProRequest | null>;
getProRequestById(id: string): Promise<ProRequest | null>;
/** Newest first; `status` omitted returns every request. */
listProRequests(status?: ProRequestStatus): Promise<ProRequest[]>;
countPendingProRequests(): Promise<number>;
decideProRequest(id: string, patch: ProRequestDecision): Promise<ProRequest | null>;
```

`ProRequestInput` carries `user_id` plus the validated answers.
`ProRequestDecision` carries `status`, `decided_by`, and the optional grant
window. Clearing the notice flag and setting `is_pro` reuse the existing
`updateUser`, so no new user-mutation method is needed.

The mock backend seeds one pending request from `jane@example.com` so the admin
queue is not empty on a fresh local run, matching how `mock.ts` already seeds
users, scans and site entries.

## i18n

Both dictionaries (`en`, `ar`) gain a `pro` section: form labels and
placeholders, the option labels for all four enums, the lifecycle strings
("Request under review", "Pro until {date}"), the accept toast, the validation
messages, and the admin queue's column headers and buttons. The `profile`
section gains `askForPro`. Arabic values are real translations, not English
placeholders; the RTL layout needs no special handling because the dialog uses
the same logical-property utilities as the rest of the app.

## Testing

Vitest, matching the existing 33-file suite:

- `lib/pro/validate.test.ts` — a table over every field rule, including each
  role's URL requirement, `javascript:` and hostless URLs rejected, pitch at
  exactly 300 and 301 chars, and unknown enum values rejected rather than
  silently stored.
- `lib/pro/grant.test.ts` — `addOneMonth` on 31 Jan (→ 28 Feb), 31 Jan of a
  leap year (→ 29 Feb), 30 Apr, 31 Dec (year rollover), and a mid-month date.
- `lib/pro/guards.test.ts` — `canRequestPro` for: free user with no request
  (allowed), pending (blocked), refused (allowed), already Pro (blocked),
  superadmin (blocked).
- `lib/pro/actions.test.ts` — against the mock DB: submit → row is pending;
  second submit → `alreadyPending` and still one row; accept → user is Pro with
  a one-month window and the notice flag set; acknowledge → flag cleared, Pro
  untouched; refuse → user row unchanged and a new request allowed.
- `lib/admin/overdue.test.ts` — the overdue selector: past end date and Pro
  (listed), future end date (not listed), null window (not listed), end date
  past but Pro already revoked (not listed).

## Files touched

New: `supabase/migrations/0008_pro_requests.sql`, `src/lib/pro/{validate,grant,
guards,actions}.ts`, `src/lib/admin/overdue.ts`,
`src/app/(app)/profile/pro-request-dialog.tsx`,
`src/components/feedback/pro-notice-toast.tsx`,
`src/app/(app)/admin/pro-requests/{page,request-card}.tsx`, and the five test
files above.

Changed: `src/lib/types.ts`, `src/lib/db/{index,mock,supabase}.ts`,
`src/lib/admin/actions.ts` (clear the window on toggle-off),
`src/app/(app)/profile/{page,plan-card}.tsx`, `src/app/(app)/layout.tsx`,
`src/app/(app)/admin/page.tsx`, `src/i18n/dictionaries/{en,ar}.ts`.

## Accepted consequences

- **A grant does not end itself.** Between `pro_grant_ends_at` and the moment
  the superadmin flips the toggle, the user keeps Pro. The overdue banner makes
  this visible on every admin visit; nothing enforces it. This is a deliberate
  choice to avoid a scheduler on the Render free plan, and the design is one
  function away from automatic expiry if that changes: the banner's selector is
  exactly the predicate a job would run.
- **Refusals are invisible to the applicant**, so a user who is refused and
  re-applies immediately may keep re-applying. Accepted for launch scale.
- **The form is self-reported.** The profile URL is a link for the superadmin to
  check by hand; nothing verifies ownership of it.
