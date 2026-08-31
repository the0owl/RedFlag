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
