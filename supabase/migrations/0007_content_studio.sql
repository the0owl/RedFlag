-- Content Studio: image provider credentials + the pack library.
--
-- The image provider is a SECOND provider (a different service from the chat
-- model), configured through the admin UI only. Its key is stored AES-256-GCM
-- encrypted, exactly like api_key: ciphertext + iv + auth_tag, never plaintext.

alter table public.admin_settings
  add column if not exists image_api_base_url text,
  add column if not exists image_api_model_name text,
  add column if not exists image_encrypted_api_key text,
  add column if not exists image_iv text,
  add column if not exists image_auth_tag text;

-- Pack library. One row per content pack; the document itself is jsonb so the
-- schema lives in TypeScript (src/lib/studio/pack.ts) and can evolve without a
-- migration. Superadmin-only data, reached only through the service role.
create table if not exists public.content_packs (
  slug        text primary key,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  brief       text not null default '',
  locale      text not null default 'en',
  pack        jsonb not null
);

create index if not exists content_packs_created_idx
  on public.content_packs (created_at desc);

alter table public.content_packs enable row level security;
-- No policies: the service role bypasses RLS, and nothing else may read packs.

-- Private bucket for generated image plates. Served only through
-- /studio/asset/[slug]/[name], which gates on the superadmin role.
insert into storage.buckets (id, name, public)
values ('studio-assets', 'studio-assets', false)
on conflict (id) do nothing;
