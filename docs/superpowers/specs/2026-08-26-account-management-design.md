# Account Management — Design

**Date:** 2026-08-26
**Status:** Approved in chat. Stage 1 revised the same day: "username" became a
real username with dual username-or-email sign-in, replacing the earlier
display-name reading. Stage 2 and the cross-cutting sections are unchanged
except where the username replaces the display name.

## Problem

Two gaps in the account surface:

1. **Sign-up collects too little.** [`password-form.tsx`](../../../src/components/auth/password-form.tsx)
   asks for email and password only. There is no username, so the app has nothing
   to call the user (the navbar shows a raw email) and nothing to sign in with
   but an address, and there is no password confirmation, so a typo in the one
   password field creates an account nobody can sign back into.
2. **`/profile` is read-only.** [`profile/page.tsx`](../../../src/app/(app)/profile/page.tsx)
   renders a plan badge, a credit count, and a member-since date. Everything a
   user might actually want to *do* — rename themselves, change a password,
   cancel, resume, read an invoice, close the account — is either missing or
   bounced off to Stripe's hosted portal. The webhook tracks only
   `checkout.session.completed` and `customer.subscription.deleted`, so even a
   read-only "renews on the 22nd" is impossible today: nothing stores a period
   end or a scheduled cancellation.

## Decisions (from user)

| Question | Decision |
|---|---|
| What is "username"? | **A real username.** Sign-up collects username + email + password + confirm. Sign-in accepts **either** the username or the email. Stored as `users.username`, editable on the account page. |
| Delete account? | **Yes**, guarded by typing the account email. |
| Change email? | **No** — shown read-only. Supabase's email change needs a confirmation click on *both* addresses, and with no custom SMTP the built-in mailer only reaches the org team at ~2/hour, so the flow would silently fail for real users. |
| Cancel / resume / invoices | **In-app**, not the hosted portal. |
| Card details | **Stay in Stripe's portal.** Accepting card input in-app means PCI scope and Stripe Elements. The existing portal button narrows to that one job. |

### Rejected approaches

- **Read subscription state from Stripe on every render, store nothing.** Looks
  like it removes the webhook work, but doesn't: `is_pro` gates scanning
  app-wide and only the webhook maintains it. Adds two Stripe round-trips per
  profile view and has no mock-mode story.
- **Keep all billing in the hosted portal.** Nearly free, but cancel, resume,
  and billing history would stay off the page — which is the request.
- **Make `username` `not null`.** Only the password sign-up form can collect one.
  Google OAuth and email OTP both create accounts without ever showing that form,
  so a required column would break two of the three ways into the app. See §1.3.
- **Look the username up with `.ilike()`.** `_` is a legal username character
  *and* a `LIKE` wildcard, so `.ilike("sara_a")` also matches `saraXa` — a
  lookup that can resolve to the wrong account and hand out a session for it.
  Killed in favour of `.eq()` against a generated lowercase column (§1.1).
- **Reserve usernames in a separate table at sign-up.** Closes the confirmation-
  window race in §1.5 completely, but adds a table, a release-on-failure path,
  and orphan cleanup to protect a window of milliseconds whose fallback is
  already graceful.

## Delivery order

Two stages. Stage 1 introduces the columns Stage 2 edits, so it lands first; each
is independently shippable.

---

# Stage 1 — Sign-up and sign-in: username, email, password, confirm

## 1.1 Schema

One migration for both stages, so it is one paste into the Supabase SQL editor:
`supabase/migrations/0004_account_management.sql`

```sql
alter table public.users
  add column if not exists username             text,
  add column if not exists username_lower       text generated always as (lower(username)) stored,
  add column if not exists subscription_status  text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists current_period_end   timestamptz;

create unique index if not exists users_username_lower_idx
  on public.users (username_lower);
```

Every column is nullable or defaulted, so existing rows and every current reader
keep working untouched. Stage 1 uses `username` and `username_lower`.

`username_lower` is a stored generated column, not a trigger and not a habit of
lowercasing at the call site, because both of those can be bypassed by a writer
that forgets. It exists so that uniqueness and lookup are both **case-
insensitive** while the column the user sees keeps the casing they typed:

- the unique index is on `username_lower`, so `Sara_A` and `sara_a` collide;
- every lookup is `.eq("username_lower", value.toLowerCase())` — never
  `.ilike("username", …)`, which would treat the legal `_` character as a
  wildcard and can resolve to a different account entirely.

Postgres unique indexes permit many `NULL`s, so every account without a username
coexists happily under the same index.

## 1.2 Types and DB backends

`AppUser` in [`types.ts`](../../../src/lib/types.ts) gains:

```ts
username: string | null;              // as typed; matched case-insensitively
subscription_status: string | null;   // Stripe's own value, verbatim
cancel_at_period_end: boolean;
current_period_end: string | null;    // ISO
```

`username_lower` is deliberately **not** on `AppUser`. It is a derived storage
detail, and leaving it off the type is what stops `updateUser`'s
`Partial<AppUser>` passthrough from ever trying to write to a generated column.

`subscription_status` stores Stripe's string (`active`, `trialing`, `past_due`,
`canceled`, …) rather than a derived enum of our own — a local enum would have to
be re-mapped every time Stripe adds a state, and the mapping is only ever needed
at the point of display.

`rowToUser` in [`db/supabase.ts`](../../../src/lib/db/supabase.ts) and the seed
objects in [`db/mock.ts`](../../../src/lib/db/mock.ts) mirror the four fields.

Two new methods on the `Database` interface in
[`db/index.ts`](../../../src/lib/db/index.ts), both implemented in the Supabase
and mock backends:

```ts
/** Case-insensitive username lookup. Server-only; used to resolve sign-in. */
getUserByUsername(username: string): Promise<AppUser | null>;

/** Claim a username. "taken" is a domain outcome, not an exception. */
setUsername(id: string, username: string): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }>;
```

`setUsername` is a dedicated method rather than a `updateUser(id, { username })`
call because losing a uniqueness race is an ordinary thing that happens to a
valid form submission, and the caller has to be able to tell it apart from a
genuine failure. Modelling it as a return value keeps that distinction in the
type instead of in a Postgres error code the UI layer would have to parse.

### The `updateUser` defect this exposed

[`updateUser`](../../../src/lib/db/supabase.ts) destructures only `data` and
discards `error`, so a rejected write returns `null` — indistinguishable from
"no such user". Every caller already treats `null` as failure, so surfacing the
error as a throw changes silent data loss into a visible one. It is worth fixing
here rather than later because of the webhook: a swallowed write there loses a
subscription state change permanently, whereas a throw returns non-2xx and
**Stripe retries**. Fix: check `error` and throw.

## 1.3 `normalizeUsername` — one unit, three consumers

New file `src/lib/account/username.ts`, pure and unit-tested:

```ts
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

/** Trim, then null unless 3–30 characters of [A-Za-z0-9_]. Casing preserved. */
export function normalizeUsername(value: unknown): string | null;

/** Names we keep for ourselves — compared case-insensitively. */
export function isReservedUsername(username: string): boolean;
```

The reserved list covers impersonation risks rather than routing ones —
`admin`, `administrator`, `superadmin`, `root`, `support`, `help`, `staff`,
`team`, `security`, `billing`, `redflag`, `official`, `noreply`, `system`,
`moderator`. Nothing in this design puts a username in a URL, so path collisions
are not the concern; someone signing messages as `support` is. Every entry is
spellable under the charset below — a hyphenated `no-reply` would be dead weight
in the list, because `normalizeUsername` rejects it two checks earlier.

**The charset is load-bearing, not cosmetic.** Excluding `@` is what makes the
sign-in rule in §1.4 total and unambiguous: an identifier containing `@` can only
be an email, and one without it can only be a username. If `@` were ever
permitted in a username, that rule would have two valid readings for the same
input.

Three call sites: sign-up validation, session provisioning, and the profile
editor. The provisioning one matters for more than tidiness — `user_metadata` is
user-controlled (a client can write anything to it through the Supabase JS API,
including `username: "admin"`), so the value must be re-normalized *and*
re-checked against the reserved list on the way **into** our table, not just on
the way out of our form.

### Why `username` is nullable

There are three ways into this app, and only one of them can ask for a username:

| Entry path | Can collect a username? |
|---|---|
| password sign-up | yes — the form in §1.6 |
| email OTP | no — the flow is address + six-digit code |
| Google OAuth | no — the flow never renders our form |

A `not null` column would therefore break OTP and Google sign-up outright. So:
**email sign-in always works; username sign-in works once a username is set;**
and the profile card in §2.3 is where an OTP or Google user picks one. That card
is not a nicety — without it, those users would have no way to ever get a
username.

## 1.4 Validation

[`errors.ts`](../../../src/lib/auth/errors.ts) stays pure and Supabase-free.
`validateSignUpInput` moves to a single object argument, which reads better at
the call site and stops the parameter list growing:

```ts
export interface SignUpInput {
  username: string;
  email: string;
  password: string;
  confirm: string;
}
export function validateSignUpInput(input: SignUpInput): AuthErrorCode | null;
```

Three new `AuthErrorCode` members: `usernameInvalid`, `usernameUnavailable`,
`passwordMismatch`.

Checks run in the order the fields appear on screen — username, email, password,
confirm — so the reported error is always the topmost bad field:

1. `normalizeUsername(username) === null` → `usernameInvalid`
2. `isReservedUsername(username)` → `usernameUnavailable`
3. not email-shaped → `invalidEmail`
4. `password.length < PASSWORD_MIN_LENGTH` → `passwordTooShort`
5. `password !== confirm` → `passwordMismatch`

Then, in the action because it needs the database, one async check:

6. `db.getUserByUsername(username) !== null` → `usernameUnavailable`

**Check 6 runs before `supabase.auth.signUp`, not after.** Rejecting afterwards
would mean an auth user already existed for a submission the form is about to
report as failed, and the user's retry with a different username would then hit
`emailInUse` for their own half-made account.

**"Reserved" and "taken" share one code on purpose.** Both mean "you cannot have
this one", the user's next action is identical either way, and giving them
separate copy would let anyone map the reserved list by probing. One
`usernameUnavailable` reading "That username isn't available" covers both.

Similarly, `usernameInvalid` covers empty, too short, too long, and bad
characters as a single code, because one instruction — "3–30 characters, letters,
numbers and underscores" — answers all four, whereas "username too short" is
confusing text to show someone who typed nothing at all.

Confirmation is checked **server-side only**. A client-side copy of the rule is a
second source of truth that drifts.

`validateSignInInput` keeps its shape and its vagueness; only its first parameter
is renamed from `email` to `identifier`, since that is now what it holds.
Sign-in stays deliberately non-specific because naming which half was wrong tells
an attacker which accounts exist.

The existing `errors.test.ts` calls the old two-argument `validateSignUpInput`
and must be updated first, red before green.

## 1.5 Sign-in: resolving an identifier

`signInWithPassword` reads `identifier` instead of `email` and resolves it to an
address before authenticating:

```ts
let email = identifier;
if (!identifier.includes("@")) {
  const found = await getDb().getUserByUsername(identifier);
  if (!found) return { error: "invalidCredentials" };
  email = found.email;
}
// …unchanged from here: supabase.auth.signInWithPassword({ email, password })
```

An unknown username returns the same `invalidCredentials` as a wrong password, so
the response reveals nothing about which accounts exist.

**The lookup is safe to put on the `Database` interface** because live mode
always has the service-role key — `usingMockDb()` is
`!(isSupabaseConfigured() && hasServiceRole())`, so a live `SupabaseDatabase`
by construction has a client that bypasses RLS. Nothing new is granted to the
browser: the lookup runs inside a server action and the resolved email is never
returned to the client, so this does not become an email-enumeration oracle the
way a `security definer` RPC callable by `anon` would.

**Accepted:** an unknown username returns marginally faster than a wrong
password, since it skips the password hash. The two responses are byte-identical
and the difference is well inside network jitter, so it is not worth a decoy
hash.

Mock mode does the same resolution and then matches the seeded email as it does
today.

The OTP form stays **email-only**. It mails a code to an address, so an address
is what it needs; accepting a username there would mean resolving one to an email
purely to send mail to it. The password tab's field is labelled "Username or
email" and the OTP tab's stays "Email", which is a real difference rather than an
inconsistency.

## 1.6 Plumbing the username to the row

- **Live sign-up** passes it as auth metadata:
  `signUp({ email, password, options: { emailRedirectTo, data: { username } } })`,
  landing in `auth.users.raw_user_meta_data`.
- **`ensureUser`** grows an optional `username` in the `Database` interface and
  both backends. Because the unique index can still reject it, `ensureUser`
  catches the unique violation and **retries the insert with `username: null`**.
  An account is worth more than the name on it: the alternative is a confirmed
  auth user with no application row, which is an account that cannot sign in at
  all.
- **`getSession`** re-validates before provisioning, treating the metadata as the
  untrusted input it is:

  ```ts
  const claimed = normalizeUsername(user.user_metadata?.username);
  const username = claimed && !isReservedUsername(claimed) ? claimed : null;
  return db.ensureUser({ id, email: user.email, username });
  ```

  `ensureUser` already returns early for an existing row, so a username the user
  later edits is never overwritten by the stale sign-up metadata.
- **Mock sign-up** passes the username straight to `ensureUser`.

With "Confirm email" OFF, `signUp` returns a session immediately, so the very
next request provisions the row and the username is live from the first page
view. With it ON, the row is provisioned on the first request after the emailed
link is clicked, and the username survives in metadata until then.

**Accepted race:** in that second case the username is not reserved until
confirmation, so two people can sign up wanting the same one. The first to
confirm gets it; the second is provisioned with `username: null` and picks
another on the profile page — which is exactly the state an OTP or Google user
starts in, so it needs no extra code path. A reservation table would close the
window; see *Rejected approaches*.

## 1.7 Form

[`password-form.tsx`](../../../src/components/auth/password-form.tsx):

| Mode | Fields |
|---|---|
| sign-in | `identifier` ("Username or email", `autoComplete="username"`), password |
| sign-up | username, email, password, confirm password |

`autoComplete` is `username` on the sign-up username field, `email` on the email
field, and `new-password` on both password fields. The username field carries a
short static hint with the rule ("3–30 characters — letters, numbers and
underscores"), because a charset rejection is the one error a user cannot guess
the fix for.

One adjacent defect to fix while here: the mode toggle swaps the action but
`useFormState` keeps its state, so an error raised in one mode survives into the
other. Today that shows a sign-up error above a sign-in form; with these fields
it gets worse — "Passwords don't match" would appear over a form with one
password field, and "That username isn't available" over a form with no username
field. Fix: extract the inner form into a subcomponent keyed by `mode`, so
switching remounts it and clears the state.

New `auth` dictionary keys in both `en` and `ar`: `identifierLabel`,
`identifierPlaceholder`, `usernameLabel`, `usernamePlaceholder`, `usernameHint`,
`confirmPasswordLabel`, `usernameInvalid`, `usernameUnavailable`,
`passwordMismatch`.

---

# Stage 2 — `/profile` becomes an account page

## 2.1 File layout

The current page is one 163-line component; six sections inside it would be
unreadable. It splits the way `/admin/sites` does — a server component that
fetches and composes, one file per card:

| File | Job |
|---|---|
| `profile/page.tsx` | fetch user + invoices + password-capability, compose |
| `profile/profile-card.tsx` | username editor; email read-only |
| `profile/password-card.tsx` | current + new + confirm |
| `profile/plan-card.tsx` | plan, credits, renewal date, upgrade / cancel / resume |
| `profile/invoices-card.tsx` | billing history |
| `profile/danger-card.tsx` | delete account |

Actions split by concern:

- `src/lib/account/actions.ts` — `saveUsername`, `changePassword`, `deleteAccount`
- `src/lib/billing/actions.ts` — gains `cancelSubscription`, `resumeSubscription`
- `src/lib/billing/invoices.ts` — `listInvoices`, `formatInvoiceAmount`
- `src/lib/account/username.ts` — `normalizeUsername`, `isReservedUsername` (§1.3)
- `src/lib/account/validate.ts` — the remaining pure validators, unit-tested

## 2.2 Action shape: typed state vs. void

Forms **with user input** (username, password, delete) return typed state,
exactly like the registry forms: a rejected value stays on screen under a
translated message, and nothing depends on a redirect plus a toast.

Forms with **no input** (upgrade, cancel, resume, portal) stay `void` actions
that mutate and `revalidatePath("/profile")`. There is no user text to preserve,
so typed state would be ceremony.

## 2.3 Profile card

Username in an editable field, email beside it as static text with a short note
that it cannot be changed.

`saveUsername` calls `requireSession`, then runs the same three checks as
sign-up in the same order — `normalizeUsername` → `usernameInvalid`,
`isReservedUsername` → `usernameUnavailable`, `db.setUsername` returning
`{ ok: false, reason: "taken" }` → `usernameUnavailable` — then revalidates
`/profile` and `/` and returns `{ saved: true }`. Uniqueness is decided by the
index inside `setUsername`, not by a read-then-write, so two people renaming to
the same username at once cannot both win.

**When `user.username === null` the card leads with a prompt to pick one**, and
says that a username lets them sign in without typing their email. This is the
only path by which an OTP or Google user ever gets a username (§1.3), so it is
load-bearing rather than decorative.

Re-typing the current username is a no-op save, not an error: `setUsername`
matches the row by `id`, so the unique index never sees a conflict with itself.

## 2.4 Password card

Three fields: current, new, confirm.

**Re-authentication is the point.** Supabase's `updateUser({ password })` does
*not* require the old password, so without an explicit check a stolen session
cookie is enough to lock the real owner out of their own account. The current
password is verified first, against a throwaway client built with
`persistSession: false` — the live session cookie must not be rotated by a
verification call. Only then does the normal server client update the password.

Failure paths:

- wrong current password → `wrongCurrentPassword`
- new password too short → `passwordTooShort`
- new ≠ confirm → `passwordMismatch`
- new === current → `passwordUnchanged`
- mock mode (no real passwords) → the card renders a plain "not available in
  demo mode" notice rather than pretending to work
- **Google-only accounts have no password.** A new `getAuthProviders()` helper in
  `session.ts` reads `app_metadata.providers`; when `email` is absent the page
  passes `canChangePassword: false` and the card explains that sign-in happens
  through Google. Without this the user would get "current password is
  incorrect" for a password that never existed.

## 2.5 Plan card

Reads only fields already on `AppUser`, so it renders with no Stripe call. The
branches are checked **in this order**, first match wins — the order is load-
bearing, not cosmetic, because a `past_due` user is still a Pro user and must not
fall through to the upgrade offer:

| # | State | Shows |
|---|---|---|
| 1 | superadmin | unlimited note, no billing controls |
| 2 | `subscription_status === "past_due"` | payment-problem warning + **Manage payment method** |
| 3 | pro, canceling | "Pro until {date}" + **Resume** |
| 4 | pro, not canceling | "Pro · renews {date}" + **Cancel** + **Manage payment method** |
| 5 | otherwise | the existing Pro offer + upgrade button |

Branch 5 doubles as re-subscribe: an account whose period has fully lapsed is
back to `is_pro: false` and sees the upgrade offer again, so "renewal" after a
completed cancellation needs no separate control.

The **Manage payment method** button is the existing portal action with its label
re-worded from "Manage billing" — the portal is no longer where billing gets
managed, only where a card gets replaced, and the old label would now be a lie.

`cancelSubscription` sets `cancel_at_period_end: true` — access runs to the end
of the paid period instead of vanishing mid-month. `resumeSubscription` flips it
back. Both guard on `stripe_subscription_id`, branch for mock mode (where cancel
simply clears `is_pro`), and write the same fields to our table immediately after
the Stripe call so the page is correct before the webhook arrives.

## 2.6 Billing history

`listInvoices(user)` returns our own type, not Stripe's, so the card has no
Stripe import:

```ts
export interface Invoice {
  id: string;
  number: string | null;
  created: string;        // ISO
  amountPaid: number;     // minor units, as Stripe reports them
  currency: string;
  status: string | null;
  hostedUrl: string | null;
  pdfUrl: string | null;
}
```

`invoices.list({ customer, limit: 12 })`, called only when `stripe_customer_id`
is set, and wrapped so a Stripe outage renders an empty state instead of
500-ing the whole account page — billing history is the least important thing on
it and must not be able to take the rest down.

`formatInvoiceAmount(minor, currency, locale)` is pure and tested. It divides by
100 except for Stripe's zero-decimal currencies (JPY, KRW, VND and the rest of
that list), where the minor unit *is* the unit and dividing would show a hundred
times too little.

## 2.7 Danger zone — delete account

`deleteAccount` requires the typed confirmation to equal the account **email**,
compared case-insensitively after trimming; a mismatch returns `confirmMismatch`.
The email rather than the username on purpose: it is longer and less habitual to
type, which is the entire function of a confirmation field.

**Ordering matters:** cancel the Stripe subscription *first* and abort with an
error if that call fails. Deleting the user first and failing to cancel would
leave a subscription billing a customer who no longer has an account.

Then `createSupabaseAdminClient().auth.admin.deleteUser(id)` — the existing
`on delete cascade` from `auth.users` takes the `public.users` row, and the
cascade from `users` takes their scans. Deleting the row also releases the
username back to the pool, since the unique index has nothing left to conflict
with. Mock mode calls a new `db.deleteUser(id)`, added to the `Database`
interface and both backends. Finally the session is cleared and the request
redirects to `/login`.

**A superadmin cannot delete their own account here.** It would lock the only
admin out of the admin panel, and it is not what the control is for.

## 2.8 Webhook

[`webhook/route.ts`](../../../src/app/api/stripe/webhook/route.ts) adds
`customer.subscription.created` and `customer.subscription.updated`:

```ts
is_pro: sub.status === "active" || sub.status === "trialing" || sub.status === "past_due",
subscription_status: sub.status,
cancel_at_period_end: sub.cancel_at_period_end,
current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
stripe_subscription_id: sub.id,
```

`past_due` counts as Pro on purpose. Stripe enters that state on the first failed
charge and then retries on its own dunning schedule; treating it as "not Pro"
would cut a paying customer's access the moment one card declined, before Stripe
had a chance to retry. Access ends when the subscription genuinely reaches
`canceled` or `unpaid`, both of which arrive as their own events.

`current_period_end` sits directly on `Subscription` in the pinned SDK
(`stripe@^16.12.0`) — verified in `node_modules/stripe/types/Subscriptions.d.ts`.
It moves under `items` in the v18 line, so an SDK upgrade will need this line
revisited.

The three subscription cases now share user resolution (metadata `userId`, else
customer id), so that lookup is extracted to one helper instead of being
repeated.

## 2.9 Navbar

[`user-menu.tsx`](../../../src/components/layout/user-menu.tsx) takes a
`username` prop and uses it for the menu label and the avatar initials, falling
back to the email as today when it is null. Its local `initials()` helper is
widened to take either — currently it splits on `@`, which a username has no
reason to contain. Without this the field the user just filled in never appears
anywhere.

---

# Cross-cutting

## Mock mode

Every action branches on `usingMockDb()`, so the whole surface stays usable with
no Supabase and no Stripe:

| Action | Mock behaviour |
|---|---|
| sign-up | username written straight to the mock row |
| sign-in | username resolved to an email against the in-memory rows, then matched as today |
| save username | case-insensitive scan of the in-memory rows, then writes |
| change password | unavailable, with a notice saying so |
| upgrade | grants Pro immediately (existing behaviour) |
| cancel | clears `is_pro` immediately |
| resume | re-grants `is_pro` |
| invoices | empty state |
| delete account | removes the mock row, clears the cookie |

The two seeded identities gain usernames (`demo`, `admin` — the latter is on the
reserved list, which is fine: the list is enforced on user input, not on seeds).

## i18n

New copy extends the existing `profile` block with `profile.username`,
`profile.password`, `profile.billing`, and `profile.danger` sub-objects, plus a
`profile.errors` map keyed by the action error codes. `ar` is typed as
`typeof en`, so tsc rejects any key added to one dictionary and not the other.
Error text is resolved through the same `problemText`-style helper used by the
registry forms, where the `keyof` bound makes a new untranslated code a compile
error rather than a rendered `undefined`.

Usernames are ASCII-only, so the username field and the sign-in identifier field
both carry `dir="ltr"` like the existing email input, and stay left-to-right in
the Arabic layout.

## Testing

Unit tested (pure, no Supabase or Stripe imports):

- `normalizeUsername` — trimming, length bounds, casing preserved, and rejection
  of spaces, `@`, hyphens, dots and other punctuation
- `isReservedUsername` — case-insensitive matching
- `validateSignUpInput` — each code, and the field-order precedence
- identifier disambiguation — that an `@` routes to email and its absence to
  username, including a username containing `_`
- password-change validation — mismatch, too short, unchanged
- delete confirmation matching — case and whitespace insensitivity
- `formatInvoiceAmount` — normal and zero-decimal currencies

Browser-verified in mock mode: sign-up with a username and a deliberately
mismatched confirmation, a taken username, a reserved username, sign-in by
username and by email, the username editor, cancel/resume, the delete
confirmation guard, plus Arabic/RTL and both themes.

**Not verifiable locally:** cancel, resume, and real invoice listing all need
live Stripe keys; the unique-index race and the `ensureUser` null-username
fallback need live Postgres. These will be written against the SDK and Postgres
semantics and reported as untested — they need a run against Stripe test mode
with the webhook forwarded, and against a real Supabase project.

## Operational checklist for the user

1. Run `supabase/migrations/0004_account_management.sql` in the SQL editor. It
   adds the columns and the unique index; existing accounts keep a null username
   until their owners set one on the profile page.
2. Add `customer.subscription.created` and `customer.subscription.updated` to the
   webhook endpoint's enabled events in the Stripe dashboard.
3. Nothing else — no new environment variables.

## Out of scope

- Changing the email address (decided above)
- In-app card entry
- Invoice pagination beyond the most recent 12
- Downloading a data export
- Cooldowns, rate limits or history on username changes
- Public profiles, or usernames appearing in URLs
- Signing in by username on the OTP tab (§1.5)
- The forgot-password reset flow, which stays email-based and untouched
