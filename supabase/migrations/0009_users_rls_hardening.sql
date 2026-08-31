-- 0009: stop a signed-in user from rewriting their own authorization state.
--
-- 0001 created:
--   create policy "users_update_own" on public.users for update using (auth.uid() = id);
--
-- That is row-scoped but not COLUMN-scoped, and public.users is where this app
-- keeps every authorization and entitlement decision: role ('user' |
-- 'superadmin'), is_pro, scan_credits, deleted_at, the stripe_* linkage, and
-- since 0008 the pro_grant_* window. requireSuperadmin() reads that row
-- verbatim (src/lib/auth/session.ts), and roleForEmail() only ever seeds a
-- *new* row, so the column is authoritative on every request.
--
-- Supabase grants ALL on public tables to anon/authenticated by default and the
-- anon key ships in the browser bundle, so PostgREST was directly reachable:
--   PATCH /rest/v1/users?id=eq.<own uid>  {"role":"superadmin","is_pro":true}
-- passed the policy (auth.uid() = id holds before and after the write) and
-- handed any registered user the admin panel, every other user's email and
-- Stripe IDs, and saveAiSettings — which can repoint the AI provider base URL
-- at a host of their choosing.
--
-- Note that adding `with check (auth.uid() = id)` would have fixed nothing:
-- Postgres already applies a FOR UPDATE policy's USING expression to the
-- post-update row, so `id` was never reassignable. The missing piece was column
-- scoping, so that is what this migration adds.
--
-- Fix, in two independent layers so neither alone is load-bearing:
--   1. drop the policy — no application code needs it. Every write in the app
--      goes through the service-role client (src/lib/db/supabase.ts), which
--      bypasses RLS entirely, so nothing regresses.
--   2. revoke the table-level write grants, so re-adding a permissive policy
--      later cannot silently reopen this.
--
-- SELECT is deliberately left alone: "users_select_own" is correctly row-scoped
-- and reading your own row is harmless.

drop policy if exists "users_update_own" on public.users;

revoke insert, update, delete on public.users from anon, authenticated;

-- Same treatment for scans: reads stay row-scoped via "scans_select_own", but
-- nothing should let a client forge or edit a scan record (toxicity_score and
-- findings_json are rendered on the public /scan/[id] share page).
revoke insert, update, delete on public.scans from anon, authenticated;
