# Account Management — Design

**Date:** 2026-08-26
**Status:** Approved in chat; spec awaiting review.

## Problem

Two gaps in the account surface:

1. **Sign-up collects too little.** [`password-form.tsx`](../../../src/components/auth/password-form.tsx)
   asks for email and password only. There is no name, so the app has nothing to
   call the user (the navbar shows a raw email), and no password confirmation, so
   a typo in the one password field creates an account nobody can sign back into.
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
| What is "username"? | **Display name.** Sign-in stays email + password. Stored as `users.display_name`, editable on the account page. |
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

## Delivery order

Two stages. Stage 1 introduces the column Stage 2 edits, so it lands first; each
is independently shippable.

---

# Stage 1 — Sign-up: name, password, confirm password

## 1.1 Schema

One migration for both stages, so it is one paste into the Supabase SQL editor:
`supabase/migrations/0004_account_management.sql`

```sql
alter table public.users
  add column if not exists display_name         text,
  add column if not exists subscription_status  text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists current_period_end   timestamptz;
```

Every column is nullable or defaulted, so existing rows and every current reader
keep working untouched. Stage 1 uses only `display_name`.

## 1.2 Types and DB backends

`AppUser` in [`types.ts`](../../../src/lib/types.ts) gains:

```ts
display_name: string | null;
subscription_status: string | null;   // Stripe's own value, verbatim
cancel_at_period_end: boolean;
current_period_end: string | null;    // ISO
```

`subscription_status` stores Stripe's string (`active`, `trialing`, `past_due`,
`canceled`, …) rather than a derived enum of our own — a local enum would have to
be re-mapped every time Stripe adds a state, and the mapping is only ever needed
at the point of display.

`rowToUser` in [`db/supabase.ts`](../../../src/lib/db/supabase.ts) and the seed
objects in [`db/mock.ts`](../../../src/lib/db/mock.ts) mirror the four fields.
`updateUser` needs no change: it passes a `Partial<AppUser>` straight through and
the field names are the column names.

## 1.3 `normalizeDisplayName` — one unit, three consumers

New file `src/lib/account/display-name.ts`, pure and unit-tested:

```ts
export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 60;

/** Trim, collapse inner whitespace, strip control characters. Null if out of bounds. */
export function normalizeDisplayName(value: unknown): string | null;
```

Three call sites: sign-up validation, session provisioning, and the profile
editor. The session one matters for more than tidiness — `user_metadata` is
user-controlled (a client can write anything to it through the Supabase JS API),
so the value must be re-validated on the way *into* our table, not just on the
way out of our form.

## 1.4 Validation

[`errors.ts`](../../../src/lib/auth/errors.ts) stays pure and Supabase-free.
`validateSignUpInput` moves to a single object argument, which reads better at
the call site and stops the parameter list growing:

```ts
export interface SignUpInput {
  email: string;
  password: string;
  confirm: string;
  name: string;
}
export function validateSignUpInput(input: SignUpInput): AuthErrorCode | null;
```

Two new `AuthErrorCode` members: `nameTooShort`, `passwordMismatch`.

Checks run in the order the fields appear on screen — name, email, password,
confirm — so the reported error is always the topmost bad field:

1. `normalizeDisplayName(name) === null` → `nameTooShort`
2. not email-shaped → `invalidEmail`
3. `password.length < PASSWORD_MIN_LENGTH` → `passwordTooShort`
4. `password !== confirm` → `passwordMismatch`

A blank name normalizes to `null` too, so `nameTooShort` covers both empty and
one-character input. Its copy therefore has to read as an instruction rather than
a complaint — "Enter your name (at least 2 characters)" — because "too short" is
confusing text to show someone who typed nothing at all.

Confirmation is checked **server-side only**. A client-side copy of the rule is a
second source of truth that drifts.

`validateSignInInput` is untouched: sign-in stays deliberately vague, because
naming which half was wrong tells an attacker which addresses have accounts.

The existing `errors.test.ts` calls the old two-argument form and must be updated
first, red before green.

## 1.5 Plumbing the name to the row

- **Live sign-up** passes it as auth metadata:
  `signUp({ email, password, options: { emailRedirectTo, data: { display_name: name } } })`,
  landing in `auth.users.raw_user_meta_data`.
- **`ensureUser`** grows an optional `display_name` in the `Db` interface and both
  backends.
- **`getSession`** reads it back when provisioning:
  `db.ensureUser({ id, email, display_name: normalizeDisplayName(user.user_metadata?.display_name) })`.
  `ensureUser` already returns early for an existing row, so a name the user
  later edits is never overwritten by the stale sign-up metadata.
- **Mock sign-up** passes the name straight to `ensureUser`.

With "Confirm email" OFF, `signUp` returns a session immediately, so the very
next request provisions the row and the name is present from the first page view.
With it ON, the row is provisioned on the first request after the emailed link is
clicked — the name survives in metadata until then.

## 1.6 Form

[`password-form.tsx`](../../../src/components/auth/password-form.tsx) renders the
name and confirm inputs **only in signup mode**; sign-in is byte-for-byte
unchanged. `autoComplete="name"` and `autoComplete="new-password"`.

One adjacent defect to fix while here: the mode toggle swaps the action but
`useFormState` keeps its state, so an error raised in one mode survives into the
other. Today that shows a sign-up error above a sign-in form; once
`passwordMismatch` exists it gets worse, because "Passwords don't match" would
appear over a form with one password field. Fix: extract the inner form into a
subcomponent keyed by `mode`, so switching remounts it and clears the state.

New `auth` dictionary keys in both `en` and `ar`: `nameLabel`, `namePlaceholder`,
`confirmPasswordLabel`, `nameTooShort`, `passwordMismatch`.

---

# Stage 2 — `/profile` becomes an account page

## 2.1 File layout

The current page is one 163-line component; six sections inside it would be
unreadable. It splits the way `/admin/sites` does — a server component that
fetches and composes, one file per card:

| File | Job |
|---|---|
| `profile/page.tsx` | fetch user + invoices + password-capability, compose |
| `profile/profile-card.tsx` | display-name editor; email read-only |
| `profile/password-card.tsx` | current + new + confirm |
| `profile/plan-card.tsx` | plan, credits, renewal date, upgrade / cancel / resume |
| `profile/invoices-card.tsx` | billing history |
| `profile/danger-card.tsx` | delete account |

Actions split by concern:

- `src/lib/account/actions.ts` — `saveDisplayName`, `changePassword`, `deleteAccount`
- `src/lib/billing/actions.ts` — gains `cancelSubscription`, `resumeSubscription`
- `src/lib/billing/invoices.ts` — `listInvoices`, `formatInvoiceAmount`
- `src/lib/account/validate.ts` — pure validators, unit-tested

## 2.2 Action shape: typed state vs. void

Forms **with user input** (name, password, delete) return typed state, exactly
like the registry forms: a rejected value stays on screen under a translated
message, and nothing depends on a redirect plus a toast.

Forms with **no input** (upgrade, cancel, resume, portal) stay `void` actions
that mutate and `revalidatePath("/profile")`. There is no user text to preserve,
so typed state would be ceremony.

## 2.3 Profile card

Display name in an editable field, email beside it as static text with a short
note that it cannot be changed. `saveDisplayName` calls `requireSession`,
normalizes through `normalizeDisplayName`, rejects with `nameTooShort`, writes
via `db.updateUser`, revalidates `/profile` and `/`, and returns `{ saved: true }`.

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

`deleteAccount` requires the typed confirmation to equal the account email,
compared case-insensitively after trimming; a mismatch returns `confirmMismatch`.

**Ordering matters:** cancel the Stripe subscription *first* and abort with an
error if that call fails. Deleting the user first and failing to cancel would
leave a subscription billing a customer who no longer has an account.

Then `createSupabaseAdminClient().auth.admin.deleteUser(id)` — the existing
`on delete cascade` from `auth.users` takes the `public.users` row, and the
cascade from `users` takes their scans. Mock mode calls a new `db.deleteUser(id)`,
added to the `Db` interface and both backends. Finally the session is cleared and
the request redirects to `/login`.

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
`displayName` prop and uses it for the label and the avatar initials, falling
back to the email as today. Without this the field the user just filled in never
appears anywhere.

---

# Cross-cutting

## Mock mode

Every action branches on `usingMockDb()`, so the whole surface stays usable with
no Supabase and no Stripe:

| Action | Mock behaviour |
|---|---|
| sign-up | name written straight to the mock row |
| save name | writes to the mock row |
| change password | unavailable, with a notice saying so |
| upgrade | grants Pro immediately (existing behaviour) |
| cancel | clears `is_pro` immediately |
| resume | re-grants `is_pro` |
| invoices | empty state |
| delete account | removes the mock row, clears the cookie |

## i18n

New copy extends the existing `profile` block with `profile.name`,
`profile.password`, `profile.billing`, and `profile.danger` sub-objects, plus a
`profile.errors` map keyed by the action error codes. `ar` is typed as
`typeof en`, so tsc rejects any key added to one dictionary and not the other.
Error text is resolved through the same `problemText`-style helper used by the
registry forms, where the `keyof` bound makes a new untranslated code a compile
error rather than a rendered `undefined`.

## Testing

Unit tested (pure, no Supabase or Stripe imports):

- `normalizeDisplayName` — trimming, whitespace collapse, control characters, bounds
- `validateSignUpInput` — each code, and the field-order precedence
- password-change validation — mismatch, too short, unchanged
- delete confirmation matching — case and whitespace insensitivity
- `formatInvoiceAmount` — normal and zero-decimal currencies

Browser-verified in mock mode: sign-up with a name and a deliberately mismatched
confirmation, name edit, cancel/resume, the delete confirmation guard, plus
Arabic/RTL and both themes.

**Not verifiable locally:** cancel, resume, and real invoice listing all need
live Stripe keys. These will be written against the SDK types and reported as
untested — they need a run against Stripe test mode with the webhook forwarded.

## Operational checklist for the user

1. Run `supabase/migrations/0004_account_management.sql` in the SQL editor.
2. Add `customer.subscription.created` and `customer.subscription.updated` to the
   webhook endpoint's enabled events in the Stripe dashboard.
3. Nothing else — no new environment variables.

## Out of scope

- Changing the email address (decided above)
- Username-based sign-in
- In-app card entry
- Invoice pagination beyond the most recent 12
- Downloading a data export
