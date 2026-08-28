-- ItsFlag AI — admin-managed site registry (migration 0003)
--
-- Terms-of-Service URLs are un-guessable by heuristic: they live on foreign
-- subdomains, on different registrable domains entirely (reddit.com ->
-- redditinc.com), and behind opaque paths. src/lib/analysis/known-sites.ts holds
-- a curated set in code; this table lets an admin extend it at runtime (one row
-- at a time, or by CSV import) with no deploy.
--
-- Discovery reads this table FIRST and falls back to the file, so the rows below
-- mirror known-sites.ts rather than replacing it: an admin can correct a curated
-- URL by editing its row, and a database outage degrades to the file.
--
-- `domain` is the registrable domain (lowercase, no `www.`) derived from
-- site_url by registrableDomain() in src/lib/analysis/discovery.ts. It is the
-- lookup key, never typed by hand — a stray `www.` would produce a row that
-- silently matches nothing.

create table if not exists public.site_registry (
  id         uuid primary key default gen_random_uuid(),
  domain     text not null unique,
  name       text not null,
  site_url   text not null,
  -- Nullable on purpose: a site can be registered before its ToS URL is known,
  -- which is exactly what the admin panel's coverage metric measures.
  tos_url    text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security: server-only, like admin_settings. All reads and writes go
-- through the service-role key, so no anon/auth policy is defined.
-- ---------------------------------------------------------------------------
alter table public.site_registry enable row level security;

-- Reuse the trigger function created in 0001.
drop trigger if exists site_registry_set_updated_at on public.site_registry;
create trigger site_registry_set_updated_at
  before update on public.site_registry
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Seed: the curated set from known-sites.ts, so the admin panel opens with the
-- sites the scanner already resolves instead of an empty table. Idempotent —
-- `do nothing` preserves any admin edit made after a previous run.
-- ---------------------------------------------------------------------------
insert into public.site_registry (domain, name, site_url, tos_url) values
  ('google.com',    'Google',        'https://www.google.com',    'https://policies.google.com/terms'),
  ('youtube.com',   'YouTube',       'https://www.youtube.com',   'https://www.youtube.com/t/terms'),
  ('facebook.com',  'Facebook',      'https://www.facebook.com',  'https://www.facebook.com/legal/terms'),
  ('x.com',         'X',             'https://x.com',             'https://x.com/en/tos'),
  ('twitter.com',   'Twitter',       'https://twitter.com',       'https://x.com/en/tos'),
  ('instagram.com', 'Instagram',     'https://www.instagram.com', 'https://help.instagram.com/581066165581870'),
  ('wikipedia.org', 'Wikipedia',     'https://www.wikipedia.org', 'https://foundation.wikimedia.org/wiki/Terms_of_Use'),
  ('amazon.com',    'Amazon',        'https://www.amazon.com',    'https://www.amazon.com/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQXXM'),
  ('apple.com',     'Apple',         'https://www.apple.com',     'https://www.apple.com/legal/internet-services/terms/site.html'),
  ('microsoft.com', 'Microsoft',     'https://www.microsoft.com', 'https://www.microsoft.com/en-us/legal/terms-of-use'),
  ('linkedin.com',  'LinkedIn',      'https://www.linkedin.com',  'https://www.linkedin.com/legal/user-agreement'),
  ('reddit.com',    'Reddit',        'https://www.reddit.com',    'https://www.redditinc.com/policies/user-agreement'),
  ('netflix.com',   'Netflix',       'https://www.netflix.com',   'https://help.netflix.com/legal/termsofuse'),
  ('tiktok.com',    'TikTok',        'https://www.tiktok.com',    'https://www.tiktok.com/legal/terms-of-service'),
  ('yahoo.com',     'Yahoo',         'https://www.yahoo.com',     'https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html'),
  ('whatsapp.com',  'WhatsApp',      'https://www.whatsapp.com',  'https://www.whatsapp.com/legal/terms-of-service'),
  ('pinterest.com', 'Pinterest',     'https://www.pinterest.com', 'https://policy.pinterest.com/en/terms-of-service'),
  ('twitch.tv',     'Twitch',        'https://www.twitch.tv',     'https://www.twitch.tv/p/en/legal/terms-of-service'),
  ('zoom.us',       'Zoom',          'https://zoom.us',           'https://explore.zoom.us/en/terms'),
  ('github.com',    'GitHub',        'https://github.com',        'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service'),
  ('openai.com',    'OpenAI',        'https://openai.com',        'https://openai.com/policies/terms-of-use'),
  ('spotify.com',   'Spotify',       'https://www.spotify.com',   'https://www.spotify.com/legal/end-user-agreement/')
on conflict (domain) do nothing;
