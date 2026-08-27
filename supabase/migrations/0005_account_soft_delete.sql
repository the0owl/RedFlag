-- Account soft-delete. Closing an account marks the row instead of removing it,
-- so billing history survives and a mistaken deletion is reversible. Run once
-- in the Supabase SQL editor. Nullable/defaulted, so existing rows are untouched.
alter table public.users
  add column if not exists deleted_at timestamptz;

-- Speeds up the "is this account closed?" gate on the session hot path.
create index if not exists users_deleted_at_idx
  on public.users (deleted_at);
