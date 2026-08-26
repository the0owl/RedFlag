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
