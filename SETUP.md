# ItsFlag AI — Setup

ItsFlag AI analyzes a website's Terms of Service / Privacy Policy and flags legal,
financial, and privacy traps. It runs in two modes:

- **Mock mode** (default, zero config) — in-memory data, canned analysis, and
  demo sign-in buttons. Great for exploring the UI instantly.
- **Live mode** — real Supabase auth + database, Stripe billing, and a real
  OpenAI-compatible AI provider. Activated per-service by adding env keys.

Each external service is behind an interface with a mock and a live
implementation, chosen at runtime by which keys are present.

---

## 1. Quick start (mock mode)

```bash
npm install
npm run dev
```

Open http://localhost:3000. You'll be sent to `/login` — use the
**Enter as demo user** or **Enter as superadmin** buttons (shown only when
Supabase isn't configured). No accounts, keys, or database required.

What works in mock mode: sign-in, scanning (canned bilingual results),
history, public share pages, the profile/credits flow, and the full admin
dashboard — all against in-memory seed data that resets on server restart.

---

## 2. Environment variables

Copy the example file and fill in only what you need:

```bash
cp .env.example .env.local
```

`.env.local` is gitignored — **never commit real secrets**. Any service whose
keys are absent automatically falls back to mock behavior.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Public base URL (OAuth + share links). Default `http://localhost:3000`. |
| `ENCRYPTION_SECRET_KEY` | 32-byte hex/base64 key for AES-256-GCM encryption of the stored AI API key. |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Enable live auth + DB (client). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side DB access (required for live mode). |
| `SUPERADMIN_EMAIL` | Superadmin email. Default `yussefa20002@gmail.com`. |
| `SUPERADMIN_PASSWORD` | Superadmin password, used **only** by the seed script. Leave blank otherwise. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRO_PRICE_ID` | Enable real $3.99/mo Pro checkout. |
| `AI_BASE_URL` / `AI_MODEL_NAME` / `AI_API_KEY` | Optional env fallback for the AI provider (the admin panel takes priority). |

Generate an encryption key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Live mode — Supabase

1. Create a project at https://supabase.com and copy the **Project URL**, the
   **anon** key, and the **service_role** key into `.env.local`.
2. Open the SQL editor and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
   It creates `users`, `scans`, `admin_settings` and enables RLS.
3. **Google OAuth:** Authentication → Providers → Google. Add your Google
   client ID/secret, and set the redirect URL to
   `https://<your-project>.supabase.co/auth/v1/callback`. In Authentication →
   URL Configuration, add `${NEXT_PUBLIC_APP_URL}/auth/callback` to the allowed
   redirect URLs.
4. Seed the superadmin (set `SUPERADMIN_PASSWORD` in `.env.local` first):

   ```bash
   npm run seed:admin
   ```

   This creates the auth user and the `users` row with `role=superadmin`,
   `is_pro=true`, and unlimited credits. **Change the password after first login.**

Email/password and Google sign-in are both enabled; the superadmin role is
granted by matching `SUPERADMIN_EMAIL`.

---

## 4. Live mode — Stripe (Pro plan)

1. Create a **$3.99/month recurring** price and copy its price ID to
   `STRIPE_PRO_PRICE_ID`.
2. Add `STRIPE_SECRET_KEY`.
3. Create a webhook endpoint pointing at `${NEXT_PUBLIC_APP_URL}/api/stripe/webhook`
   for `checkout.session.completed` and `customer.subscription.deleted`; copy the
   signing secret to `STRIPE_WEBHOOK_SECRET`. Locally:

   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```

Without Stripe keys, the upgrade flow runs in mock mode (flips `is_pro` directly).

---

## 5. AI provider

Sign in as the superadmin and open **/admin → AI provider settings**. Enter the
base URL (any OpenAI-compatible endpoint), model name, and API key. The key is
**AES-256-GCM encrypted** with `ENCRYPTION_SECRET_KEY` before it is stored;
plaintext is never persisted. Admin settings override the optional `AI_*` env
fallback. Without either, scanning uses the canned mock analyzer.

---

## 6. Security notes

- Secrets live only in `.env.local` (gitignored). The superadmin password is
  read from the environment by the seed script and is never written to source.
- The AI API key is encrypted at rest (AES-256-GCM: ciphertext + IV + auth tag).
- All server data access uses the service-role client with app-layer
  authorization; RLS is enabled as defense in depth.
- Admin routes are role-gated on the server. Treat the seed password as exposed
  and rotate it immediately after setup.
