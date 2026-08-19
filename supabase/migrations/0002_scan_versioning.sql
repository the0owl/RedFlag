-- RedFlag AI — scan versioning + shared cache (migration 0002)
-- Adds the columns the scanner needs to (a) reuse a prior analysis across users
-- and (b) detect when a site's TOS has changed since the last scan.
-- All columns are nullable, so existing rows and the mock backend stay valid.

alter table public.scans add column if not exists canonical_url text;
alter table public.scans add column if not exists content_hash  text;
alter table public.scans add column if not exists effective_date date;

-- Cache lookups are "latest scan for this canonical URL + language".
create index if not exists scans_canonical_lang_idx
  on public.scans (canonical_url, language, created_at desc);
