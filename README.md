# ItsFlag AI

**Read the fine print, instantly.** ItsFlag AI analyzes any website's Terms of
Service / Privacy Policy and surfaces the legal, financial, and privacy traps
hidden inside — with a plain-language summary, a 0–100 toxicity score, and
per-clause findings, in **English or Arabic** (full RTL).

Paste a domain (`tiktok.com`) or a direct link. ItsFlag AI auto-discovers the
ToS page, reads every clause, and returns structured findings in the language
you scanned in.

---

## Quick start (zero config)

The app runs **out of the box in mock mode** — no accounts, no keys, no
database. Every external dependency has a mock implementation that activates
automatically when its keys are absent.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. On the login screen use the **dev sign-in
switch**:

- **Enter as demo user** — a normal free account (3 scan credits, seeded history).
- **Enter as superadmin** — the admin dashboard (`yussefa20002@gmail.com`).

What works in mock mode:

- **Auth** — in-memory users + a dev sign-in switch (no real OAuth needed).
- **Database** — in-memory store, seeded with demo users and sample scans.
- **Analysis** — canned, realistic results (deterministic per domain, EN + AR).
- **Billing** — fake checkout that instantly grants Pro.

Mock state lives in memory and resets when the dev server restarts.

---

## How mock vs. live is decided

There is no `MOCK=true` flag. Each subsystem checks whether its own credentials
are present and picks the mock or live path at runtime:

| Subsystem  | Live when…                                              | Otherwise |
| ---------- | ------------------------------------------------------- | --------- |
| Database   | `NEXT_PUBLIC_SUPABASE_URL` + anon key set               | in-memory mock DB |
| Auth       | Supabase configured                                     | dev sign-in switch |
| Billing    | `STRIPE_SECRET_KEY` set                                 | instant-grant mock checkout |
| Analysis   | AI settings saved in Admin (or `AI_*` env fallback)     | canned sample analysis |
| Key crypto | `ENCRYPTION_SECRET_KEY` set                             | refuses to store an API key |

You can go live one piece at a time — e.g. real Supabase + Stripe while still
using the sample analyzer.

---

## Going live

Copy the template and fill in real values:

```bash
cp .env.example .env.local
```

`.env.local` is gitignored — **all secrets live there, never in source.**

### 1. Database + Auth (Supabase)

1. Create a Supabase project.
2. Run the schema in `supabase/migrations/0001_init.sql` (SQL editor or CLI).
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and
   `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
4. (Optional) Enable Google OAuth in Supabase → Authentication → Providers.
   The callback route is `/auth/callback`. Email/password works with no extra setup.

### 2. Seed the superadmin

```bash
npm run seed:admin
```

Reads `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` from `.env.local` and creates
the superadmin (role `superadmin`, Pro, unlimited scans). The password is read
from the environment only — it is never written to source.

### 3. Encryption key (required before storing an AI key)

Generate a 32-byte (64 hex character) key with either:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```bash
openssl rand -hex 32
```

Put the result in `ENCRYPTION_SECRET_KEY`. The AI API key is encrypted with
**AES-256-GCM** before it is written to the database. If this key is not set,
the Admin panel **refuses to store** an API key rather than saving it in
plaintext.

> Use the **same** value in every environment (local + Vercel), and **never
> change it once an API key has been saved** — a different key can't decrypt
> the stored ciphertext, and the Admin panel would fail to read the key.

### 4. AI provider

Sign in as superadmin → **Admin → AI provider settings**. Enter an
OpenAI-compatible base URL, model name, and API key. The key is encrypted on
save. (Env fallbacks `AI_BASE_URL` / `AI_MODEL_NAME` / `AI_API_KEY` are only
used if no settings row exists yet.)

### 5. Stripe ($3.99/mo Pro)

1. Create a recurring **Price** for the Pro plan; put its ID in `STRIPE_PRO_PRICE_ID`.
2. Set `STRIPE_SECRET_KEY`.
3. Add a webhook endpoint pointing at `/api/stripe/webhook`; put its signing
   secret in `STRIPE_WEBHOOK_SECRET`. The webhook flips `is_pro` on
   subscription events.

### 6. Document discovery (Jina)

Get a key at [jina.ai/api-dashboard](https://jina.ai/api-dashboard/) and put it in
`JINA_API_KEY`. Two endpoints back the discovery ladder in
`src/lib/analysis/discovery.ts`:

- **`r.jina.ai`** renders a page before extracting it, so legal links that only
  appear after JavaScript runs are visible. Works without a key at a lower
  per-IP rate limit.
- **`s.jina.ai`** is the last-resort web search for sites that never link their
  policies, or that answer the crawler with a bot wall. This one **returns 401
  without a key**, so leaving `JINA_API_KEY` blank permanently disables the final
  rung — walled sites then fail with the `siteBlocked` error instead of being
  resolved from outside.

New accounts get a one-time grant of free tokens rather than a monthly
allowance, so watch the balance in the dashboard as scan volume grows.

Then build and run:

```bash
npm run build
npm run start
```

---

## Deploy to Vercel

1. Push this project to a GitHub/GitLab repository and import it in Vercel. The
   framework preset, build command, and output are all detected automatically —
   a Next.js app needs no custom build configuration.
2. **Settings → Environments → Environment Variables**, add everything from
   `.env.example` that isn't blank. Choose **Secret** for keys and tokens, and
   tick **Production, Preview and Development** so branch deploys work too.
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
     `SUPABASE_SERVICE_ROLE_KEY` — Supabase → Project Settings → API.
   - `ENCRYPTION_SECRET_KEY` — the **same** 64-hex value as your `.env.local`.
   - `JINA_API_KEY` — [jina.ai/api-dashboard](https://jina.ai/api-dashboard/).
     Without it, document discovery loses its web-search rung.
   - `STRIPE_*` / `AI_*` — leave out to keep those parts in mock mode.
3. After the first deploy, set `NEXT_PUBLIC_APP_URL` to the live URL (your custom
   domain if you have one, e.g. `https://www.itsflag.com`) and **redeploy** —
   `NEXT_PUBLIC_*` values are inlined at build time, and Vercel does not apply
   env changes to a deployment that is already running.
4. Seed the superadmin once **from your machine**, against the same Supabase
   project: `npm run seed:admin`. (Or just sign up in the app with the
   superadmin email — `defaultsForEmail` grants it superadmin automatically.)
5. If using Stripe, point a webhook at `https://<your-domain>/api/stripe/webhook`
   and set `STRIPE_WEBHOOK_SECRET`.
6. Using Google OAuth? Add the live domain to the authorized redirect URIs in the
   Google Cloud console, and to Supabase → Authentication → URL Configuration.
   A stale URI from a previous host silently breaks sign-in.

---

## Content studio

Superadmin-only content machine for social posts and carousels.

- **UI:** `/studio` — brief, format picker, live canvas preview, copy editor, plate
  generation, export.
- **CLI:** `npm run studio -- templates` for the format list, then
  `npm run studio -- draft "<brief>" --targets score-card,ig-post`.
- **Claude skill:** `.claude/skills/itsflag-content/`.

Copy is grounded-only: every number must come from the database, enforced by a
validator rather than by prompt wording. The image provider (base URL, model, key)
is configured in Admin → Image provider and encrypted at rest, exactly like the
analysis provider — no image keys in `.env`.

PNG rendering happens in the browser (`/studio/export?pack=<slug>&auto=1`), so the
CLI prints that URL instead of writing pixels itself.

---

## Security notes

- **Change the superadmin password after your first login.** Treat any password
  used during setup as exposed. It is set only via `SUPERADMIN_PASSWORD` in your
  gitignored `.env.local` and passed to the seed script — never commit it.
- **All secrets go in `.env.local`** (gitignored). Nothing sensitive is committed.
- **The AI API key is stored AES-256-GCM encrypted**; storage is refused if
  `ENCRYPTION_SECRET_KEY` is unset.
- **`SUPABASE_SERVICE_ROLE_KEY` is server-only** — it must never reach the client.
- **Admin routes are role-gated server-side** (superadmin only), independent of
  the navbar.
- **Credits** are deducted only on a fully successful scan, and only for
  non-Pro users.

---

## Scripts

| Command             | Description                               |
| ------------------- | ----------------------------------------- |
| `npm run dev`       | Start the dev server (mock mode if no keys). |
| `npm run build`     | Production build.                          |
| `npm run start`     | Run the production build.                  |
| `npm run lint`      | ESLint.                                    |
| `npm run seed:admin`| Create/update the superadmin (live mode).  |
| `npm run studio`    | Content studio CLI (`-- templates`, `-- draft …`). |

---

## Routes

**Pages**

- `/` — scanner (auth required)
- `/login` — sign in (OAuth + email/password; dev switch in mock mode)
- `/profile` — plan, credits, upgrade / manage billing
- `/history` — your past scans
- `/admin` — superadmin dashboard (stats, AI settings, user management)
- `/scan/[id]` — public, read-only shared result (no navbar)
- `/terms`, `/privacy`, `/refunds` — public legal documents (EN/AR, printable)

**API / handlers**

- `POST /api/analyze` — discover ToS, extract text, run analysis, deduct credit
- `POST /api/stripe/webhook` — Stripe subscription events → `is_pro`
- `GET /auth/callback` — Supabase OAuth callback

---

## Tech stack

Next.js 14 (App Router) · React 18 · TypeScript (strict) · Tailwind CSS +
shadcn/ui · Supabase (Auth + Postgres) · Stripe · Cheerio + Jina Reader for ToS
extraction · OpenAI-compatible AI provider · cookie-based i18n (EN/AR) with full
RTL.
