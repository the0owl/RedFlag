-- RedFlag AI — initial schema
-- Run this in the Supabase SQL editor (or via the Supabase CLI) for LIVE mode.
-- All server-side writes use the service-role key and bypass RLS; the policies
-- below are defense-in-depth for anything that ever uses the anon/auth client.

-- Needed for gen_random_uuid() (usually already enabled on Supabase).
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- users: mirrors auth.users, holds app role, credits and billing state.
-- The id equals the Supabase auth user id.
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id                      uuid primary key references auth.users (id) on delete cascade,
  email                   text not null unique,
  role                    text not null default 'user' check (role in ('user', 'superadmin')),
  scan_credits            integer not null default 3 check (scan_credits >= 0),
  is_pro                  boolean not null default false,
  stripe_customer_id      text,
  stripe_subscription_id  text,
  created_at              timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- scans: one row per completed analysis.
-- ---------------------------------------------------------------------------
create table if not exists public.scans (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.users (id) on delete cascade,
  base_url       text not null,
  scanned_url    text not null,
  toxicity_score integer not null check (toxicity_score between 0 and 100),
  findings_json  jsonb not null,
  language       text not null default 'en' check (language in ('en', 'ar')),
  created_at     timestamptz not null default now()
);

create index if not exists scans_user_id_created_at_idx
  on public.scans (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- admin_settings: single-row table (id = 'default') for the AI provider.
-- The API key is stored encrypted (AES-256-GCM): ciphertext + iv + auth tag.
-- ---------------------------------------------------------------------------
create table if not exists public.admin_settings (
  id                text primary key default 'default',
  api_base_url      text,
  api_model_name    text,
  encrypted_api_key text,
  iv                text,
  auth_tag          text,
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.users          enable row level security;
alter table public.scans          enable row level security;
alter table public.admin_settings enable row level security;

-- users: a signed-in user may read and update only their own row.
drop policy if exists "users_select_own" on public.users;
create policy "users_select_own" on public.users
  for select using (auth.uid() = id);

drop policy if exists "users_update_own" on public.users;
create policy "users_update_own" on public.users
  for update using (auth.uid() = id);

-- scans: a signed-in user may read only their own scans. (Public share pages
-- are served by the server using the service-role key, which bypasses RLS.)
drop policy if exists "scans_select_own" on public.scans;
create policy "scans_select_own" on public.scans
  for select using (auth.uid() = user_id);

-- admin_settings: no anon/auth policies -> only the service role can touch it.

-- ---------------------------------------------------------------------------
-- Keep admin_settings.updated_at fresh on every write. The app upserts the
-- row without setting the column, so a trigger owns the timestamp.
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists admin_settings_set_updated_at on public.admin_settings;
create trigger admin_settings_set_updated_at
  before update on public.admin_settings
  for each row execute function public.set_updated_at();

-- Ensure the singleton settings row always exists (empty until configured
-- from the Admin panel). Idempotent.
insert into public.admin_settings (id) values ('default')
  on conflict (id) do nothing;
