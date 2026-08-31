# Content Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a content-creation machine for the ItsFlag AI brand — a Claude skill, a superadmin-gated `/studio` UI, a headless CLI, eleven social templates, grounded-only AI copy, and AI image plates from a provider configured through the UI.

**Architecture:** A `ContentPack` JSON document is the single artifact. It is produced by the AI copy layer from a database-derived `FactPack`, persisted behind a `StudioStore` (Supabase table + storage bucket when configured, local files otherwise, so the studio works deployed **and** locally), and rendered by pure Canvas 2D `draw(ctx, spec, tokens)` functions that serve the live preview, the single export and the batch export alike. The Claude skill and the `/studio` page are two front doors onto the same pack library.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript strict, Tailwind + shadcn/ui, Supabase (Postgres + Storage), zod 3, vitest, Canvas 2D, tsx for the CLI.

**Spec:** `docs/superpowers/specs/2026-08-31-content-studio-design.md`

## Global Constraints

- **Test runner:** `npm test` (vitest, `vitest run`). A single file: `npx vitest run <path>`.
- **No new runtime dependencies.** zod, tsx and the Geist/IBM Plex fonts are already installed. Do not add `sharp`, `canvas`, `@napi-rs/canvas`, `jszip` or an SVG rasteriser.
- **Palette:** hex values come from `brand/colors/palette.json`, which mirrors `src/app/globals.css`. Flag Red `#C32228` (light) / `#EA5358` (dark), Ink `#171A21`, Paper `#FCFCFD`. Severity light: low `#207967`, medium `#BA6108`, high `#C32228`. Severity dark: low `#38B296`, medium `#F69323`, high `#EA5358`.
- **One chroma, one meaning.** Red is the mark and the high-severity finding only — never a button, link or emphasis. Never introduce a fourth chroma.
- **Score bands are fixed** in `src/lib/types.ts` (`riskLevelFromScore`): ≥67 high, ≥34 medium, else low. Import it; never restate the numbers.
- **Radius scale:** controls 8px, surfaces 10px, chips full pill.
- **Type:** Geist Sans (Latin), IBM Plex Sans Arabic (Arabic), Geist Mono for any value compared to another value (scores, domains, severities, section numbers). Prose is never mono.
- **Secrets:** every API key is encrypted with `encryptSecret` from `src/lib/encryption.ts` before it reaches the database, is never returned to the client, and is never logged or written into a pack.
- **Superadmin only:** every studio route and server action calls `requireSuperadmin()` from `src/lib/auth/session.ts`, or performs the `getSession()` → redirect → `user.role !== "superadmin"` → redirect gate used by `src/app/(app)/admin/page.tsx`.
- **Must work in both environments:** deployed (read-only filesystem) and local browser. Nothing may assume it can write to disk at runtime.
- **Voice rules** (from `brand/BRAND-GUIDELINES.md` §7): short sentences, concrete nouns, the finding then the consequence. Never state a clause is illegal, never characterise a company beyond quoting its own document, never promise legal advice. One red word per card.
- **Commit style:** `feat:` / `refactor:` / `test:` / `docs:` prefixes, as in the existing log.

---

## File Structure

**Shared AI plumbing**

| File | Responsibility |
| --- | --- |
| `src/lib/ai/request.ts` | `AiConfig` + `requestChatJson` — moved out of `analysis/ai.ts`, one HTTP path with the primary→fallback model chain |
| `src/lib/ai/image.ts` | `ImageConfig`, `resolveImageConfig()`, `generateImage()` |

**Studio core** (`src/lib/studio/`)

| File | Responsibility |
| --- | --- |
| `pack.ts` | zod schemas + inferred types for `ContentPack`, `ContentItem`, `Slide`, `Fact` |
| `store.ts` | `StudioStore` interface + `getStudioStore()` backend selection |
| `store-file.ts` | `FileStudioStore` — `content/packs/` on disk |
| `store-supabase.ts` | `SupabaseStudioStore` — `content_packs` table + `studio-assets` bucket |
| `facts.ts` | `buildFactPack()` from the `Database` interface |
| `validate.ts` | `validateGrounding()` and `lintPack()` |
| `copy.ts` | `draftPack()` — the chat call |
| `plate.ts` | `generatePlate()` — the image call, writes through the store |
| `prompts/copy.ts` | copy system prompts, per platform and locale |
| `prompts/image.ts` | image preamble, negative clause, direction library |
| `render/tokens.ts` | hex palette, type ramp, radius scale |
| `render/primitives.ts` | shared canvas helpers: `wrapText`, `drawRule`, `drawMark`, `drawDial`, `drawPlate`, `drawChip` |
| `render/frame.ts` | ground, grid, plate region, footer, headline and body blocks, index rail |
| `render/templates.ts` | `TEMPLATES` registry: id → size, cuts, plate regions, draw fn |
| `render/templates/*.ts` | one file per template's draw function |
| `render/draw.ts` | `drawItem()` — the one entry point the preview and the export share |
| `assemble.ts` | `assemblePack()` — pure, so the CLI and the actions build packs identically |
| `export-text.ts` | file names and the paste-ready caption block |
| `actions.ts` | server actions: draft, save, delete, regenerate item, generate plate |

**Routes**

| File | Responsibility |
| --- | --- |
| `src/app/(app)/studio/page.tsx` | the authoring UI shell, superadmin-gated |
| `src/app/(app)/studio/studio-client.tsx` | client container: brief, targets, draft, save |
| `src/app/(app)/studio/target-picker.tsx` | the platform / template / cut picker |
| `src/app/(app)/studio/canvas-preview.tsx` | the live canvas, filmstrip and single download |
| `src/app/(app)/studio/copy-editor.tsx` | per-field editor with the fact-source lines |
| `src/app/(app)/studio/export/page.tsx` | batch export pass (`?pack=<slug>&auto=1`) |
| `src/app/(app)/studio/export/export-client.tsx` | the export loop itself |
| `src/app/(app)/studio/asset/[slug]/[name]/route.ts` | serve a plate from either store |
| `src/app/(app)/admin/image-provider-card.tsx` | the image provider form |

**Skill + CLI**

| File | Responsibility |
| --- | --- |
| `scripts/studio.mjs` | CLI entry: `draft`, `calendar`, `from-scan`, `translate`, `lint` |
| `.claude/skills/itsflag-content/SKILL.md` | the skill body |
| `.claude/skills/itsflag-content/references/*.md` | voice, platforms, facts, image directions |

---

### Task 1: Extract the shared chat request

Pure refactor. No behaviour change, so the existing analyzer tests are the test.

**Files:**
- Create: `src/lib/ai/request.ts`
- Modify: `src/lib/analysis/ai.ts:10-19` (move `AiConfig`), `:112-154` (move `requestChatJson`)

**Interfaces:**
- Consumes: nothing.
- Produces: `export interface AiConfig { baseUrl: string; model: string; apiKey: string; fallbackModel?: string | null }` and `export async function requestChatJson<T>(config: AiConfig, body: Record<string, unknown>, timeoutMs: number, errorPrefix: string, validate: (content: string | undefined) => T): Promise<T>`.

- [ ] **Step 1: Run the existing suite to record the baseline**

Run: `npm test`
Expected: PASS. Note the number of passing tests — it must not change in this task.

- [ ] **Step 2: Create `src/lib/ai/request.ts`**

Move `AiConfig` (currently `src/lib/analysis/ai.ts:10-19`) and `requestChatJson` (currently `:112-154`) verbatim, including their doc comments. Change only the visibility (`async function` → `export async function`) and the fallback-signal import path:

```ts
import { notifyAiFallback } from "@/lib/analysis/fallback-signal";

export interface AiConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  /**
   * Optional second model on the same provider, tried when a request with
   * `model` fails. Null / absent = no fallback.
   */
  fallbackModel?: string | null;
}

// ...requestChatJson, moved verbatim and exported
```

- [ ] **Step 3: Re-export from `analysis/ai.ts` so no caller changes**

In `src/lib/analysis/ai.ts`, delete the moved declarations and add near the top:

```ts
import { requestChatJson, type AiConfig } from "@/lib/ai/request";
export type { AiConfig };
```

Remove the now-unused `notifyAiFallback` import from `analysis/ai.ts` if nothing else in the file uses it.

- [ ] **Step 4: Typecheck and re-run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS, with exactly the same test count as Step 1.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/request.ts src/lib/analysis/ai.ts
git commit -m "refactor: extract requestChatJson into src/lib/ai/request.ts"
```

---

### Task 2: Image provider — migration, storage plumbing, admin card

The image provider is a **second, independent provider** (a different service,
not a second model on the same one). It is configured only through the UI: there
is deliberately no `IMAGE_API_*` env fallback.

**Files:**
- Create: `supabase/migrations/0007_content_studio.sql`
- Create: `src/lib/ai/image.ts`
- Create: `src/lib/ai/image.test.ts`
- Create: `src/app/(app)/admin/image-provider-card.tsx`
- Modify: `src/lib/db/index.ts:26-45` (`AdminSettingsRow`, add `ImageSettingsInput`), `:124-125` (interface method)
- Modify: `src/lib/db/mock.ts:285-301`, `src/lib/db/supabase.ts:278-312`
- Modify: `src/lib/types.ts:74-79` (`AdminSettingsPublic`)
- Modify: `src/lib/admin/actions.ts` (add `saveImageSettings`)
- Modify: `src/app/(app)/admin/page.tsx` (render the new card)

**Interfaces:**
- Consumes: `encryptSecret`, `decryptSecret`, `isEncryptionConfigured` from `src/lib/encryption.ts`; `requireSuperadmin` from `src/lib/auth/session.ts`.
- Produces: `export interface ImageConfig { baseUrl: string; model: string; apiKey: string }`, `export async function resolveImageConfig(): Promise<ImageConfig | null>`, `export async function generateImage(config: ImageConfig, prompt: string, size: string): Promise<Uint8Array>`, and `Database.saveImageSettings(input: ImageSettingsInput): Promise<void>`.

- [ ] **Step 1: Write the migration**

`supabase/migrations/0007_content_studio.sql` — the whole studio's schema, so
there is one migration to run:

```sql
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
```

- [ ] **Step 2: Extend the database types and both adapters**

In `src/lib/db/index.ts`, add the five fields to `AdminSettingsRow` and a new
input type beside `AdminSettingsInput`:

```ts
export interface AdminSettingsRow {
  api_base_url: string | null;
  api_model_name: string | null;
  api_model_name_secondary: string | null;
  encrypted_api_key: string | null;
  iv: string | null;
  auth_tag: string | null;
  // Image provider — a separate service, same encryption scheme.
  image_api_base_url: string | null;
  image_api_model_name: string | null;
  image_encrypted_api_key: string | null;
  image_iv: string | null;
  image_auth_tag: string | null;
}

/**
 * Image provider settings. A separate input type — and a separate save method —
 * so writing one provider can never clear the other.
 */
export interface ImageSettingsInput {
  image_api_base_url: string;
  image_api_model_name: string;
  image_encrypted_api_key?: string;
  image_iv?: string;
  image_auth_tag?: string;
}
```

Add to the `Database` interface, next to `saveAdminSettings`:

```ts
  saveImageSettings(input: ImageSettingsInput): Promise<void>;
```

In `src/lib/db/mock.ts`, add the constant near `interface Store`:

```ts
const EMPTY_SETTINGS: AdminSettingsRow = {
  api_base_url: null,
  api_model_name: null,
  api_model_name_secondary: null,
  encrypted_api_key: null,
  iv: null,
  auth_tag: null,
  image_api_base_url: null,
  image_api_model_name: null,
  image_encrypted_api_key: null,
  image_iv: null,
  image_auth_tag: null,
};
```

then replace `saveAdminSettings` and add `saveImageSettings`:

```ts
  async saveAdminSettings(input: AdminSettingsInput): Promise<void> {
    const prev = store().settings;
    store().settings = {
      ...(prev ?? EMPTY_SETTINGS),
      api_base_url: input.api_base_url,
      api_model_name: input.api_model_name,
      api_model_name_secondary: input.api_model_name_secondary || null,
      // Keep the previously stored key if a new one wasn't supplied.
      encrypted_api_key:
        input.encrypted_api_key ?? prev?.encrypted_api_key ?? null,
      iv: input.iv ?? prev?.iv ?? null,
      auth_tag: input.auth_tag ?? prev?.auth_tag ?? null,
    };
  }

  async saveImageSettings(input: ImageSettingsInput): Promise<void> {
    const prev = store().settings;
    store().settings = {
      ...(prev ?? EMPTY_SETTINGS),
      image_api_base_url: input.image_api_base_url,
      image_api_model_name: input.image_api_model_name,
      image_encrypted_api_key:
        input.image_encrypted_api_key ?? prev?.image_encrypted_api_key ?? null,
      image_iv: input.image_iv ?? prev?.image_iv ?? null,
      image_auth_tag: input.image_auth_tag ?? prev?.image_auth_tag ?? null,
    };
  }
```

Import `ImageSettingsInput` in the type import at the top of `mock.ts`.

In `src/lib/db/supabase.ts`, map the five new columns inside `getAdminSettings`
(each as `data.<col> ?? null`) and add:

```ts
  async saveImageSettings(input: ImageSettingsInput): Promise<void> {
    const patch: Record<string, unknown> = {
      id: SETTINGS_ID,
      image_api_base_url: input.image_api_base_url,
      image_api_model_name: input.image_api_model_name,
    };
    // Only rotate the stored key when a new one was supplied.
    if (input.image_encrypted_api_key !== undefined) {
      patch.image_encrypted_api_key = input.image_encrypted_api_key;
      patch.image_iv = input.image_iv;
      patch.image_auth_tag = input.image_auth_tag;
    }
    const { error } = await this.client
      .from("admin_settings")
      .upsert(patch, { onConflict: "id" });
    if (error) throw error;
  }
```

- [ ] **Step 3: Write the failing test for `resolveImageConfig`**

Create `src/lib/ai/image.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const settings = { current: null as Record<string, unknown> | null };

vi.mock("@/lib/db", () => ({
  getDb: () => ({ getAdminSettings: async () => settings.current }),
}));

describe("resolveImageConfig", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.ENCRYPTION_SECRET_KEY = "a".repeat(64);
  });
  afterEach(() => {
    settings.current = null;
  });

  it("returns null when nothing is configured", async () => {
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toBeNull();
  });

  it("returns null when the base URL is set but the key is not", async () => {
    settings.current = {
      image_api_base_url: "https://api.example.com/v1",
      image_api_model_name: "img-1",
      image_encrypted_api_key: null,
      image_iv: null,
      image_auth_tag: null,
    };
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toBeNull();
  });

  it("decrypts a stored key", async () => {
    const { encryptSecret } = await import("@/lib/encryption");
    const enc = encryptSecret("sk-image-123");
    settings.current = {
      image_api_base_url: "https://api.example.com/v1/",
      image_api_model_name: "img-1",
      image_encrypted_api_key: enc.ciphertext,
      image_iv: enc.iv,
      image_auth_tag: enc.authTag,
    };
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toEqual({
      baseUrl: "https://api.example.com/v1/",
      model: "img-1",
      apiKey: "sk-image-123",
    });
  });

  it("returns null instead of throwing when the key cannot be decrypted", async () => {
    settings.current = {
      image_api_base_url: "https://api.example.com/v1",
      image_api_model_name: "img-1",
      image_encrypted_api_key: "not-real-ciphertext",
      image_iv: "0".repeat(24),
      image_auth_tag: "0".repeat(32),
    };
    const { resolveImageConfig } = await import("./image");
    expect(await resolveImageConfig()).toBeNull();
  });
});
```

- [ ] **Step 4: Run it and watch it fail**

Run: `npx vitest run src/lib/ai/image.test.ts`
Expected: FAIL — cannot resolve `./image`.

- [ ] **Step 5: Implement `src/lib/ai/image.ts`**

```ts
import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/encryption";

/**
 * The image provider. A different service from the chat provider, configured
 * through the admin UI only — there is no env fallback on purpose, so there is
 * exactly one place these values can come from.
 */
export interface ImageConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

/**
 * Null means "no image provider configured", which is a supported state: the
 * studio then renders without a plate. It is never an error.
 */
export async function resolveImageConfig(): Promise<ImageConfig | null> {
  const s = await getDb().getAdminSettings();
  if (
    !s?.image_api_base_url ||
    !s.image_api_model_name ||
    !s.image_encrypted_api_key ||
    !s.image_iv ||
    !s.image_auth_tag
  ) {
    return null;
  }
  try {
    return {
      baseUrl: s.image_api_base_url,
      model: s.image_api_model_name,
      apiKey: decryptSecret({
        ciphertext: s.image_encrypted_api_key,
        iv: s.image_iv,
        authTag: s.image_auth_tag,
      }),
    };
  } catch {
    // Bad ciphertext or missing ENCRYPTION_SECRET_KEY: treat as unconfigured.
    return null;
  }
}

/** 40MB ceiling on a decoded plate — a provider response is untrusted bytes. */
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 120_000;

/**
 * POST one OpenAI-compatible image generation and return the decoded bytes.
 * The magic number is checked before returning: the response is untrusted
 * input, and only PNG or JPEG is allowed through.
 */
export async function generateImage(
  config: ImageConfig,
  prompt: string,
  size: string,
): Promise<Uint8Array> {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/images/generations`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      prompt,
      size,
      n: 1,
      response_format: "b64_json",
    }),
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`image_http_${res.status}`);
  const data = await res.json();
  const b64: unknown = data?.data?.[0]?.b64_json;
  if (typeof b64 !== "string" || !b64) throw new Error("image_no_payload");

  const bytes = Uint8Array.from(Buffer.from(b64, "base64"));
  if (bytes.length === 0) throw new Error("image_empty");
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("image_too_large");
  if (!isPngOrJpeg(bytes)) throw new Error("image_bad_format");
  return bytes;
}

function isPngOrJpeg(b: Uint8Array): boolean {
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return png || jpeg;
}
```

- [ ] **Step 6: Run the test**

Run: `npx vitest run src/lib/ai/image.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 7: Add the `saveImageSettings` server action**

Append to `src/lib/admin/actions.ts`, and extend its existing db import to
`import { getDb, type AdminSettingsInput, type ImageSettingsInput } from "@/lib/db";`:

```ts
/**
 * Persist image provider settings. Separate from saveAiSettings so saving one
 * provider can never clear the other. The key is encrypted before it reaches
 * the database, and only rotated when a new one is actually entered.
 */
export async function saveImageSettings(formData: FormData): Promise<void> {
  await requireSuperadmin();

  const baseUrl = String(formData.get("image_api_base_url") ?? "").trim();
  const model = String(formData.get("image_api_model_name") ?? "").trim();
  const apiKey = String(formData.get("image_api_key") ?? "").trim();

  const input: ImageSettingsInput = {
    image_api_base_url: baseUrl,
    image_api_model_name: model,
  };

  if (apiKey) {
    if (!isEncryptionConfigured()) {
      redirect("/admin?error=encryption");
    }
    const enc = encryptSecret(apiKey);
    input.image_encrypted_api_key = enc.ciphertext;
    input.image_iv = enc.iv;
    input.image_auth_tag = enc.authTag;
  }

  await getDb().saveImageSettings(input);
  redirect("/admin?saved=image");
}
```

- [ ] **Step 8: Expose the public shape and render the card**

In `src/lib/types.ts`, add to `AdminSettingsPublic`:

```ts
  image_api_base_url: string | null;
  image_api_model_name: string | null;
  /** Whether a key is stored. The key itself never reaches the client. */
  has_image_api_key: boolean;
```

Create `src/app/(app)/admin/image-provider-card.tsx`:

```tsx
import { saveImageSettings } from "@/lib/admin/actions";

export function ImageProviderCard({
  baseUrl,
  model,
  hasKey,
}: {
  baseUrl: string | null;
  model: string | null;
  hasKey: boolean;
}) {
  return (
    <form action={saveImageSettings} className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Image provider</h2>
        <p className="text-sm text-muted-foreground">
          A separate service from the analysis model. Used by the content studio
          to generate background plates. Leave empty to render without plates.
        </p>
      </div>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Base URL</span>
        <input
          name="image_api_base_url"
          defaultValue={baseUrl ?? ""}
          placeholder="https://api.example.com/v1"
          className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Model name</span>
        <input
          name="image_api_model_name"
          defaultValue={model ?? ""}
          className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">API key</span>
        <input
          type="password"
          name="image_api_key"
          autoComplete="off"
          placeholder={hasKey ? "•••••••• stored — type to replace" : "sk-…"}
          className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-sm"
        />
      </label>
      <button
        type="submit"
        className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
      >
        Save image provider
      </button>
    </form>
  );
}
```

Render it in `src/app/(app)/admin/page.tsx` beside the AI provider card, reusing
that page's existing card wrapper markup rather than inventing a new one, and
passing values from the already-fetched settings row — `hasKey` is
`Boolean(settings?.image_encrypted_api_key)`.

- [ ] **Step 9: Typecheck and run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 10: Verify in the browser**

Start the dev server with `preview_start` (`dev`), open `/admin` as the
superadmin, confirm the Image provider card renders, save a base URL and model
with no key, then reload and confirm both persisted **and** that the AI provider
card's values are unchanged.

- [ ] **Step 11: Commit**

```bash
git add supabase/migrations/0007_content_studio.sql src/lib/ai src/lib/db src/lib/types.ts src/lib/admin/actions.ts "src/app/(app)/admin"
git commit -m "feat: UI-configured image provider, encrypted like the analysis provider"
```

---

### Task 3: Render tokens, locked to the brand kit

**Files:**
- Create: `src/lib/studio/render/tokens.ts`
- Create: `src/lib/studio/render/tokens.test.ts`

**Interfaces:**
- Consumes: `riskLevelFromScore` from `src/lib/types.ts`.
- Produces: `export type Cut = "dark" | "paper"`, `export interface CutTokens { bg: string; fg: string; muted: string; card: string; hairline: string; subtext: string; brand: string; low: string; medium: string; high: string }`, `export const CUTS: Record<Cut, CutTokens>`, `export const RADIUS: { control: number; surface: number }`, `export function bandColor(score: number, cut: Cut): string`, `export function fontSans(weight: number, px: number, locale: "en" | "ar"): string`, `export function fontMono(weight: number, px: number): string`, `export function headlineTracking(px: number): number`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/studio/render/tokens.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CUTS, RADIUS, bandColor, fontMono } from "./tokens";

const palette = JSON.parse(
  readFileSync("brand/colors/palette.json", "utf8"),
) as any;

describe("tokens", () => {
  it("matches the brand palette for the paper cut", () => {
    expect(CUTS.paper.bg).toBe(palette.light.background.hex);
    expect(CUTS.paper.fg).toBe(palette.light.foreground.hex);
    expect(CUTS.paper.card).toBe(palette.light.card.hex);
    expect(CUTS.paper.muted).toBe(palette.light.muted.hex);
    expect(CUTS.paper.hairline).toBe(palette.light.border.hex);
    expect(CUTS.paper.subtext).toBe(palette.light["muted-foreground"].hex);
    expect(CUTS.paper.brand).toBe(palette.light.brand.hex);
  });

  it("matches the brand palette for the dark cut", () => {
    expect(CUTS.dark.bg).toBe(palette.dark.background.hex);
    expect(CUTS.dark.fg).toBe(palette.dark.foreground.hex);
    expect(CUTS.dark.brand).toBe(palette.dark.brand.hex);
  });

  it("matches the severity bands in both cuts", () => {
    expect(CUTS.paper.low).toBe(palette.severity.low.light.hex);
    expect(CUTS.paper.medium).toBe(palette.severity.medium.light.hex);
    expect(CUTS.paper.high).toBe(palette.severity.high.light.hex);
    expect(CUTS.dark.low).toBe(palette.severity.low.dark.hex);
    expect(CUTS.dark.medium).toBe(palette.severity.medium.dark.hex);
    expect(CUTS.dark.high).toBe(palette.severity.high.dark.hex);
  });

  it("says red is both the brand and the high band", () => {
    expect(CUTS.paper.high).toBe(CUTS.paper.brand);
    expect(CUTS.dark.high).toBe(CUTS.dark.brand);
  });

  it("picks a band colour from a score using the shared thresholds", () => {
    expect(bandColor(12, "dark")).toBe(CUTS.dark.low);
    expect(bandColor(33, "dark")).toBe(CUTS.dark.low);
    expect(bandColor(34, "dark")).toBe(CUTS.dark.medium);
    expect(bandColor(66, "dark")).toBe(CUTS.dark.medium);
    expect(bandColor(67, "dark")).toBe(CUTS.dark.high);
    expect(bandColor(100, "dark")).toBe(CUTS.dark.high);
  });

  it("uses one radius scale", () => {
    expect(RADIUS).toEqual({ control: 8, surface: 10 });
  });

  it("builds a canvas font string", () => {
    expect(fontMono(500, 72)).toBe('500 72px "Geist Mono", monospace');
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/render/tokens.test.ts`
Expected: FAIL — cannot resolve `./tokens`.

- [ ] **Step 3: Implement `src/lib/studio/render/tokens.ts`**

```ts
import { riskLevelFromScore } from "@/lib/types";

/**
 * Canvas render tokens, mirrored from src/app/globals.css by way of
 * brand/colors/palette.json. tokens.test.ts asserts the two agree, so this file
 * cannot silently drift from the shipping palette.
 *
 * Note that `high` and `brand` are the same red in each cut. That is the whole
 * brand rule — red is the mark AND the high-severity finding, and nothing else.
 */
export type Cut = "dark" | "paper";

export interface CutTokens {
  bg: string;
  fg: string;
  muted: string;
  card: string;
  hairline: string;
  subtext: string;
  brand: string;
  low: string;
  medium: string;
  high: string;
}

export const CUTS: Record<Cut, CutTokens> = {
  paper: {
    bg: "#FCFCFD",
    fg: "#171A21",
    muted: "#F0F2F4",
    card: "#FFFFFF",
    hairline: "#DFE2E7",
    subtext: "#616875",
    brand: "#C32228",
    low: "#207967",
    medium: "#BA6108",
    high: "#C32228",
  },
  dark: {
    bg: "#0F1115",
    fg: "#F3F5F6",
    muted: "#222630",
    card: "#151719",
    hairline: "#292C32",
    subtext: "#9CA3B0",
    brand: "#EA5358",
    low: "#38B296",
    medium: "#F69323",
    high: "#EA5358",
  },
};

/** Controls 8, surfaces 10, chips are drawn as full pills. */
export const RADIUS = { control: 8, surface: 10 } as const;

/** Band colour for a score, using the shared thresholds — never re-stated. */
export function bandColor(score: number, cut: Cut): string {
  const level = riskLevelFromScore(score);
  return CUTS[cut][level];
}

/**
 * Canvas font strings. One sans token that swaps by locale, exactly as
 * --font-sans does in the app; mono is Geist Mono in both locales because it
 * only ever renders digits, domains and codes.
 */
export function fontSans(
  weight: number,
  px: number,
  locale: "en" | "ar" = "en",
): string {
  const family =
    locale === "ar"
      ? '"IBM Plex Sans Arabic", sans-serif'
      : '"Geist Sans", Geist, sans-serif';
  return `${weight} ${px}px ${family}`;
}

export function fontMono(weight: number, px: number): string {
  return `${weight} ${px}px "Geist Mono", monospace`;
}

/** Headline tracking: the bigger the type, the tighter. Returns px of letter-spacing. */
export function headlineTracking(px: number): number {
  return -(px * (px >= 64 ? 0.035 : 0.02));
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/render/tokens.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/studio/render/tokens.ts src/lib/studio/render/tokens.test.ts
git commit -m "feat: studio render tokens, asserted against the brand palette"
```

---

### Task 4: The ContentPack schema

**Files:**
- Create: `src/lib/studio/pack.ts`
- Create: `src/lib/studio/pack.test.ts`

**Interfaces:**
- Consumes: `zod` (already a dependency), `Cut` from `./render/tokens`.
- Produces: `PLATFORMS`, `TEMPLATE_IDS`, `ACCENTS`, `factSchema`, `plateSchema`, `slideSchema`, `contentItemSchema`, `contentPackSchema`, the inferred types `Fact`, `Plate`, `Slide`, `ContentItem`, `ContentPack`, `PackSummary`, the union types `Platform` and `TemplateId`, plus `export function parsePack(input: unknown): ContentPack` and `export function slugify(brief: string, date: Date): string`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/studio/pack.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parsePack, slugify, contentPackSchema } from "./pack";

const validPack = {
  slug: "2026-08-31-forced-arbitration",
  createdAt: "2026-08-31T10:00:00.000Z",
  brief: "Post about forced arbitration",
  locale: "en",
  factPackId: "fp_1",
  facts: [
    {
      id: "registry.total",
      label: "sites in the registry",
      value: 512,
      subject: null,
      source: "site_registry row count",
    },
  ],
  items: [
    {
      platform: "instagram",
      template: "ig-carousel",
      cut: "dark",
      caption: "512 sites read so far.",
      hashtags: ["#privacy", "#terms"],
      altText: "A carousel cover reading 512 sites read so far.",
      slides: [
        {
          index: 0,
          kicker: "01 — THE NUMBER",
          headline: "512 sites read so far.",
          factIds: ["registry.total"],
        },
      ],
    },
  ],
};

describe("contentPackSchema", () => {
  it("accepts a valid pack", () => {
    expect(parsePack(validPack).items[0].slides).toHaveLength(1);
  });

  it("defaults optional collections rather than leaving them undefined", () => {
    const pack = parsePack(validPack);
    expect(pack.items[0].plate).toBeNull();
    expect(pack.items[0].body).toBeUndefined();
  });

  it("rejects an unknown platform", () => {
    const bad = structuredClone(validPack);
    (bad.items[0] as any).platform = "myspace";
    expect(() => parsePack(bad)).toThrow();
  });

  it("rejects an unknown template id", () => {
    const bad = structuredClone(validPack);
    (bad.items[0] as any).template = "ig-hexagon";
    expect(() => parsePack(bad)).toThrow();
  });

  it("requires alt text on every item", () => {
    const bad = structuredClone(validPack);
    (bad.items[0] as any).altText = "";
    expect(() => parsePack(bad)).toThrow();
  });

  it("requires at least one slide", () => {
    const bad = structuredClone(validPack);
    bad.items[0].slides = [];
    expect(() => parsePack(bad)).toThrow();
  });

  it("rejects a score outside 0-100", () => {
    const bad = structuredClone(validPack);
    (bad.items[0].slides[0] as any).score = 140;
    expect(() => parsePack(bad)).toThrow();
  });

  it("round-trips through JSON", () => {
    const once = parsePack(validPack);
    expect(parsePack(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });

  it("is safe-parseable for callers that want the error", () => {
    expect(contentPackSchema.safeParse({}).success).toBe(false);
  });
});

describe("slugify", () => {
  it("prefixes the date and kebabs the brief", () => {
    expect(slugify("Forced Arbitration: what it means!", new Date("2026-08-31")))
      .toBe("2026-08-31-forced-arbitration-what-it-means");
  });

  it("truncates a long brief to six words", () => {
    expect(
      slugify("one two three four five six seven eight", new Date("2026-08-31")),
    ).toBe("2026-08-31-one-two-three-four-five-six");
  });

  it("falls back to 'pack' when the brief has no usable characters", () => {
    expect(slugify("!!! ???", new Date("2026-08-31"))).toBe("2026-08-31-pack");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/pack.test.ts`
Expected: FAIL — cannot resolve `./pack`.

- [ ] **Step 3: Implement `src/lib/studio/pack.ts`**

```ts
import { z } from "zod";

/**
 * The ContentPack is the studio's only artifact. The Claude skill writes one and
 * /studio edits it, so the schema — not either surface — is the contract.
 *
 * Facts are inlined rather than referenced by id: a pack opened six months later
 * still shows what its numbers meant when it was drafted.
 */
export const PLATFORMS = [
  "instagram",
  "x",
  "reddit",
  "linkedin",
  "shorts",
] as const;

export const TEMPLATE_IDS = [
  "ig-post",
  "ig-portrait",
  "ig-carousel",
  "ig-story",
  "x-card",
  "x-thread-card",
  "reddit-image",
  "li-doc",
  "short-cover",
  "score-card",
  "statement",
] as const;

export const factSchema = z.object({
  id: z.string().min(1),
  /** What the number counts, in lower case — read out loud after the value. */
  label: z.string().min(1),
  /** Numeric on purpose: the grounding validator compares numbers, not strings. */
  value: z.number(),
  /** The domain or clause category the number is about, when it is about one. */
  subject: z.string().nullable().default(null),
  /** How the value was obtained — a query description or a scan id. */
  source: z.string().min(1),
});

/** Teal, amber, red — plus the mark's own red. Never a fourth chroma. */
export const ACCENTS = ["low", "medium", "high", "brand"] as const;

export const slideSchema = z.object({
  index: z.number().int().min(0),
  kicker: z.string().optional(),
  headline: z.string().min(1),
  body: z.string().optional(),
  quote: z.string().optional(),
  score: z.number().int().min(0).max(100).optional(),
  /** The one accent this slide is allowed to use. */
  accent: z.enum(ACCENTS).optional(),
  factIds: z.array(z.string()).default([]),
});

export const plateSchema = z.object({
  /** File name inside the pack's asset folder — never a path. */
  assetName: z.string().min(1),
  prompt: z.string().min(1),
  direction: z.string().min(1),
  accent: z.enum(ACCENTS).default("brand"),
});

export const contentItemSchema = z.object({
  platform: z.enum(PLATFORMS),
  template: z.enum(TEMPLATE_IDS),
  cut: z.enum(["dark", "paper"]),
  caption: z.string().min(1),
  hashtags: z.array(z.string()).default([]),
  /** Required: an export without alt text is a failed export. */
  altText: z.string().min(1),
  /** Reddit markdown body. Absent for every other platform. */
  body: z.string().optional(),
  slides: z.array(slideSchema).min(1),
  plate: plateSchema.nullable().default(null),
});

export const contentPackSchema = z.object({
  slug: z.string().min(1),
  createdAt: z.string().min(1),
  brief: z.string().default(""),
  locale: z.enum(["en", "ar"]),
  factPackId: z.string().min(1),
  facts: z.array(factSchema).default([]),
  items: z.array(contentItemSchema).min(1),
});

export type Fact = z.infer<typeof factSchema>;
export type Slide = z.infer<typeof slideSchema>;
export type Plate = z.infer<typeof plateSchema>;
export type ContentItem = z.infer<typeof contentItemSchema>;
export type ContentPack = z.infer<typeof contentPackSchema>;
export type Platform = (typeof PLATFORMS)[number];
export type TemplateId = (typeof TEMPLATE_IDS)[number];

/** A pack list row — enough to render the library without loading every pack. */
export interface PackSummary {
  slug: string;
  createdAt: string;
  brief: string;
  locale: "en" | "ar";
  itemCount: number;
}

/** Throwing parse, for the places where a bad pack is a bug or a bad AI reply. */
export function parsePack(input: unknown): ContentPack {
  return contentPackSchema.parse(input);
}

/** `2026-08-31-forced-arbitration` — date first so the library sorts itself. */
export function slugify(brief: string, date: Date): string {
  const day = date.toISOString().slice(0, 10);
  const words = brief
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 6);
  return `${day}-${words.length ? words.join("-") : "pack"}`;
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/pack.test.ts`
Expected: PASS, 12 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/studio/pack.ts src/lib/studio/pack.test.ts
git commit -m "feat: ContentPack schema"
```

---

### Task 5: StudioStore — the same studio deployed and local

This is what makes the tool work **both from the website and from a local
browser**. Vercel's filesystem is read-only at runtime, so a pack cannot just be
a file; but running with the mock database there is no Supabase to write to. Two
backends behind one interface, selected by the same rule `getDb()` uses.

**Files:**
- Create: `src/lib/studio/store.ts`, `src/lib/studio/store-file.ts`, `src/lib/studio/store-supabase.ts`
- Create: `src/lib/studio/store-file.test.ts`
- Create: `src/app/(app)/studio/asset/[slug]/[name]/route.ts`
- Modify: `.gitignore` (ignore `content/packs`)

**Interfaces:**
- Consumes: `ContentPack`, `PackSummary`, `parsePack` from `./pack`; `isSupabaseConfigured`, `hasServiceRole` from `src/lib/env.ts`; the service-role client factory already used by `src/lib/db/supabase.ts`.
- Produces: `export interface StudioStore { listPacks(): Promise<PackSummary[]>; getPack(slug: string): Promise<ContentPack | null>; savePack(pack: ContentPack): Promise<void>; deletePack(slug: string): Promise<void>; putAsset(slug: string, name: string, bytes: Uint8Array): Promise<string>; readAsset(slug: string, name: string): Promise<{ bytes: Uint8Array; mime: string } | null> }` and `export function getStudioStore(): StudioStore`.

- [ ] **Step 1: Write the failing test for the file backend**

Create `src/lib/studio/store-file.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileStudioStore } from "./store-file";
import type { ContentPack } from "./pack";

let root: string;
let store: FileStudioStore;

const pack: ContentPack = {
  slug: "2026-08-31-test",
  createdAt: "2026-08-31T10:00:00.000Z",
  brief: "test",
  locale: "en",
  factPackId: "fp_1",
  facts: [],
  items: [
    {
      platform: "x",
      template: "x-card",
      cut: "dark",
      caption: "hello",
      hashtags: [],
      altText: "a card",
      slides: [{ index: 0, headline: "hello", factIds: [] }],
      plate: null,
    },
  ],
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "studio-"));
  store = new FileStudioStore(root);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("FileStudioStore", () => {
  it("returns an empty list before anything is saved", async () => {
    expect(await store.listPacks()).toEqual([]);
  });

  it("saves and reads a pack back", async () => {
    await store.savePack(pack);
    expect(await store.getPack("2026-08-31-test")).toEqual(pack);
  });

  it("summarises saved packs, newest first", async () => {
    await store.savePack(pack);
    await store.savePack({
      ...pack,
      slug: "2026-09-01-later",
      createdAt: "2026-09-01T10:00:00.000Z",
    });
    const list = await store.listPacks();
    expect(list.map((p) => p.slug)).toEqual([
      "2026-09-01-later",
      "2026-08-31-test",
    ]);
    expect(list[0].itemCount).toBe(1);
  });

  it("returns null for a missing pack", async () => {
    expect(await store.getPack("nope")).toBeNull();
  });

  it("deletes a pack", async () => {
    await store.savePack(pack);
    await store.deletePack(pack.slug);
    expect(await store.getPack(pack.slug)).toBeNull();
  });

  it("round-trips an asset", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const url = await store.putAsset(pack.slug, "plate-0.png", bytes);
    expect(url).toBe("/studio/asset/2026-08-31-test/plate-0.png");
    const read = await store.readAsset(pack.slug, "plate-0.png");
    expect(read?.mime).toBe("image/png");
    expect(Array.from(read!.bytes)).toEqual(Array.from(bytes));
  });

  it("refuses a slug or asset name containing a path separator", async () => {
    await expect(store.getPack("../secrets")).rejects.toThrow(/invalid/i);
    await expect(
      store.readAsset(pack.slug, "../../.env.local"),
    ).rejects.toThrow(/invalid/i);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/store-file.test.ts`
Expected: FAIL — cannot resolve `./store-file`.

- [ ] **Step 3: Write the interface, `src/lib/studio/store.ts`**

```ts
import { isSupabaseConfigured, hasServiceRole } from "@/lib/env";
import type { ContentPack, PackSummary } from "./pack";
import { FileStudioStore } from "./store-file";
import { SupabaseStudioStore } from "./store-supabase";

/**
 * Where packs and their generated plates live.
 *
 * Two backends because the studio has two front doors: the deployed site (whose
 * filesystem is read-only at runtime) and a local browser. With real Supabase
 * env both resolve to the same table, so a pack drafted locally shows up on the
 * deployed studio and the other way round.
 */
export interface StudioStore {
  listPacks(): Promise<PackSummary[]>;
  getPack(slug: string): Promise<ContentPack | null>;
  savePack(pack: ContentPack): Promise<void>;
  deletePack(slug: string): Promise<void>;
  /** Returns the URL the renderer should load the plate from. */
  putAsset(slug: string, name: string, bytes: Uint8Array): Promise<string>;
  readAsset(
    slug: string,
    name: string,
  ): Promise<{ bytes: Uint8Array; mime: string } | null>;
}

/** Slugs and asset names are path segments. Keep them boring. */
export function assertSafeSegment(value: string, what: string): void {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(value) || value.includes("..")) {
    throw new Error(`invalid ${what}: ${value}`);
  }
}

let cached: StudioStore | null = null;

/** Same selection rule as getDb(), so the two never disagree. */
export function getStudioStore(): StudioStore {
  if (cached) return cached;
  cached =
    isSupabaseConfigured() && hasServiceRole()
      ? new SupabaseStudioStore()
      : new FileStudioStore();
  return cached;
}
```

- [ ] **Step 4: Implement `src/lib/studio/store-file.ts`**

```ts
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parsePack, type ContentPack, type PackSummary } from "./pack";
import { assertSafeSegment, type StudioStore } from "./store";

/**
 * Local backend: packs are JSON files under content/packs/. Used in mock-db mode
 * and by the CLI when no Supabase env is present. Never used on the deployed
 * site, whose filesystem is read-only.
 */
export class FileStudioStore implements StudioStore {
  constructor(private readonly root = join(process.cwd(), "content", "packs")) {}

  private packPath(slug: string): string {
    assertSafeSegment(slug, "slug");
    return join(this.root, `${slug}.json`);
  }

  private assetPath(slug: string, name: string): string {
    assertSafeSegment(slug, "slug");
    assertSafeSegment(name, "asset name");
    return join(this.root, slug, "assets", name);
  }

  async listPacks(): Promise<PackSummary[]> {
    let names: string[];
    try {
      names = await readdir(this.root);
    } catch {
      return [];
    }
    const packs: PackSummary[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const pack = await this.getPack(name.slice(0, -5));
      if (!pack) continue;
      packs.push({
        slug: pack.slug,
        createdAt: pack.createdAt,
        brief: pack.brief,
        locale: pack.locale,
        itemCount: pack.items.length,
      });
    }
    return packs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPack(slug: string): Promise<ContentPack | null> {
    try {
      return parsePack(JSON.parse(await readFile(this.packPath(slug), "utf8")));
    } catch (err) {
      if ((err as { code?: string }).code === "ENOENT") return null;
      throw err;
    }
  }

  async savePack(pack: ContentPack): Promise<void> {
    await mkdir(this.root, { recursive: true });
    await writeFile(
      this.packPath(pack.slug),
      `${JSON.stringify(pack, null, 2)}\n`,
      "utf8",
    );
  }

  async deletePack(slug: string): Promise<void> {
    await rm(this.packPath(slug), { force: true });
    assertSafeSegment(slug, "slug");
    await rm(join(this.root, slug), { recursive: true, force: true });
  }

  async putAsset(
    slug: string,
    name: string,
    bytes: Uint8Array,
  ): Promise<string> {
    const path = this.assetPath(slug, name);
    await mkdir(join(this.root, slug, "assets"), { recursive: true });
    await writeFile(path, bytes);
    return `/studio/asset/${slug}/${name}`;
  }

  async readAsset(
    slug: string,
    name: string,
  ): Promise<{ bytes: Uint8Array; mime: string } | null> {
    const path = this.assetPath(slug, name);
    try {
      const buf = await readFile(path);
      return { bytes: new Uint8Array(buf), mime: mimeFor(name) };
    } catch (err) {
      if ((err as { code?: string }).code === "ENOENT") return null;
      throw err;
    }
  }
}

function mimeFor(name: string): string {
  return name.toLowerCase().endsWith(".jpg") ||
    name.toLowerCase().endsWith(".jpeg")
    ? "image/jpeg"
    : "image/png";
}
```

Note the ordering in `deletePack`: `packPath` validates the slug, so the
directory removal below it can only ever see a slug that already passed.

- [ ] **Step 5: Run the file-store test**

Run: `npx vitest run src/lib/studio/store-file.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 6: Implement `src/lib/studio/store-supabase.ts`**

Read `src/lib/db/supabase.ts` first and construct the client exactly the way
`SupabaseDatabase` does — same helper, same service-role key, no second pattern.

```ts
import { parsePack, type ContentPack, type PackSummary } from "./pack";
import { assertSafeSegment, type StudioStore } from "./store";

const BUCKET = "studio-assets";

/**
 * Deployed backend: packs in content_packs, plates in the private
 * studio-assets bucket. Reached only through the service role, and only from
 * superadmin-gated routes.
 */
export class SupabaseStudioStore implements StudioStore {
  // Construct `this.client` the same way SupabaseDatabase does.

  async listPacks(): Promise<PackSummary[]> {
    const { data, error } = await this.client
      .from("content_packs")
      .select("slug, created_at, brief, locale, pack")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row: any) => ({
      slug: row.slug,
      createdAt: row.created_at,
      brief: row.brief ?? "",
      locale: row.locale === "ar" ? "ar" : "en",
      itemCount: Array.isArray(row.pack?.items) ? row.pack.items.length : 0,
    }));
  }

  async getPack(slug: string): Promise<ContentPack | null> {
    assertSafeSegment(slug, "slug");
    const { data, error } = await this.client
      .from("content_packs")
      .select("pack")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    return data ? parsePack(data.pack) : null;
  }

  async savePack(pack: ContentPack): Promise<void> {
    assertSafeSegment(pack.slug, "slug");
    const { error } = await this.client.from("content_packs").upsert(
      {
        slug: pack.slug,
        created_at: pack.createdAt,
        updated_at: new Date().toISOString(),
        brief: pack.brief,
        locale: pack.locale,
        pack,
      },
      { onConflict: "slug" },
    );
    if (error) throw error;
  }

  async deletePack(slug: string): Promise<void> {
    assertSafeSegment(slug, "slug");
    const { data } = await this.client.storage.from(BUCKET).list(slug);
    if (data?.length) {
      await this.client.storage
        .from(BUCKET)
        .remove(data.map((f: { name: string }) => `${slug}/${f.name}`));
    }
    const { error } = await this.client
      .from("content_packs")
      .delete()
      .eq("slug", slug);
    if (error) throw error;
  }

  async putAsset(
    slug: string,
    name: string,
    bytes: Uint8Array,
  ): Promise<string> {
    assertSafeSegment(slug, "slug");
    assertSafeSegment(name, "asset name");
    const { error } = await this.client.storage
      .from(BUCKET)
      .upload(`${slug}/${name}`, bytes, {
        contentType: name.endsWith(".jpg") ? "image/jpeg" : "image/png",
        upsert: true,
      });
    if (error) throw error;
    return `/studio/asset/${slug}/${name}`;
  }

  async readAsset(
    slug: string,
    name: string,
  ): Promise<{ bytes: Uint8Array; mime: string } | null> {
    assertSafeSegment(slug, "slug");
    assertSafeSegment(name, "asset name");
    const { data, error } = await this.client.storage
      .from(BUCKET)
      .download(`${slug}/${name}`);
    if (error || !data) return null;
    return {
      bytes: new Uint8Array(await data.arrayBuffer()),
      mime: data.type || "image/png",
    };
  }
}
```

- [ ] **Step 7: Add the asset route**

Create `src/app/(app)/studio/asset/[slug]/[name]/route.ts` so the canvas loads a
plate identically under both backends:

```ts
import { getSession } from "@/lib/auth/session";
import { getStudioStore } from "@/lib/studio/store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { slug: string; name: string } },
) {
  const user = await getSession();
  if (!user || user.role !== "superadmin") {
    return new Response("Not found", { status: 404 });
  }
  let asset: { bytes: Uint8Array; mime: string } | null = null;
  try {
    asset = await getStudioStore().readAsset(params.slug, params.name);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!asset) return new Response("Not found", { status: 404 });
  return new Response(asset.bytes, {
    headers: {
      "content-type": asset.mime,
      "cache-control": "private, max-age=3600",
      "content-disposition": "inline",
    },
  });
}
```

404 rather than 403 for a non-superadmin: the route should not confirm that a
pack exists.

- [ ] **Step 8: Ignore local packs**

Append to `.gitignore`:

```
# content studio — local pack library (may quote customer documents; assets are large)
/content/packs
```

- [ ] **Step 9: Typecheck and run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add src/lib/studio "src/app/(app)/studio" .gitignore
git commit -m "feat: StudioStore with file and Supabase backends"
```

---

### Task 6: The fact pack — the only numbers allowed on a post

Every number in generated copy has to come from here. The fact pack is computed
from the database and inlined into the pack, so a pack renders identically a
month later even if the underlying scans change.

**Files:**
- Create: `src/lib/studio/facts.ts`
- Create: `src/lib/studio/facts.test.ts`

**Interfaces:**
- Consumes: `getDb()` and its `listAllScans()`, `countSiteEntries()`, `getScanById()`, `findSiteEntryByDomain()` from `src/lib/db`; `Scan`, `Finding`, `riskLevelFromScore` from `src/lib/types`; `Fact` from `./pack`.
- Produces: `export async function buildFactPack(opts?: { scanId?: string }): Promise<FactPack>` where `export interface FactPack { id: string; generatedAt: string; facts: Fact[] }`, and `export function factsFromScans(scans: Scan[], siteCount: number, now: string): Fact[]` — the pure function the test drives.

- [ ] **Step 1: Write the failing test**

Create `src/lib/studio/facts.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { factsFromScans } from "./facts";
import type { Scan } from "@/lib/types";

function scan(
  id: string,
  url: string,
  score: number,
  findings: Array<[string, "low" | "medium" | "high"]> = [],
): Scan {
  return {
    id,
    user_id: "u1",
    base_url: `https://${url}`,
    scanned_url: `https://${url}/terms`,
    toxicity_score: score,
    findings_json: {
      toxicity_score: score,
      summary: "s",
      findings: findings.map(([category, severity]) => ({
        category,
        title: "t",
        description: "d",
        severity,
      })),
    },
    language: "en",
    created_at: "2026-08-20T00:00:00.000Z",
  };
}

const scans = [
  scan("s1", "alpha.com", 82, [
    ["data-sharing", "high"],
    ["arbitration", "high"],
    ["unilateral-changes", "medium"],
  ]),
  scan("s2", "beta.com", 41, [["data-sharing", "medium"]]),
  scan("s3", "gamma.com", 12, [["retention", "low"]]),
];

const NOW = "2026-08-31T00:00:00.000Z";

describe("factsFromScans", () => {
  it("reports the scan count", () => {
    const f = find(factsFromScans(scans, 500, NOW), "scans.total");
    expect(f.value).toBe(3);
  });

  it("reports the registry size", () => {
    expect(find(factsFromScans(scans, 500, NOW), "registry.total").value).toBe(
      500,
    );
  });

  it("averages the score as an integer", () => {
    // (82 + 41 + 12) / 3 = 45
    expect(find(factsFromScans(scans, 500, NOW), "scans.avgScore").value).toBe(
      45,
    );
  });

  it("counts scans per band using the shipped thresholds", () => {
    const facts = factsFromScans(scans, 500, NOW);
    expect(find(facts, "scans.band.high").value).toBe(1);
    expect(find(facts, "scans.band.medium").value).toBe(1);
    expect(find(facts, "scans.band.low").value).toBe(1);
  });

  it("names the worst and best scan with score and domain", () => {
    const worst = find(factsFromScans(scans, 500, NOW), "scans.worst");
    expect(worst.value).toBe(82);
    expect(worst.subject).toBe("alpha.com");
    const best = find(factsFromScans(scans, 500, NOW), "scans.best");
    expect(best.value).toBe(12);
    expect(best.subject).toBe("gamma.com");
  });

  it("ranks the most common finding categories", () => {
    const top = find(factsFromScans(scans, 500, NOW), "findings.top1");
    expect(top.subject).toBe("data-sharing");
    expect(top.value).toBe(2);
  });

  it("counts high-severity findings across all scans", () => {
    expect(
      find(factsFromScans(scans, 500, NOW), "findings.high").value,
    ).toBe(2);
  });

  it("gives every fact a source string and an id", () => {
    for (const f of factsFromScans(scans, 500, NOW)) {
      expect(f.id).toMatch(/\S/);
      expect(f.source).toMatch(/\S/);
      expect(typeof f.label).toBe("string");
    }
  });

  it("returns only the registry fact when there are no scans", () => {
    const facts = factsFromScans([], 500, NOW);
    expect(facts.map((f) => f.id)).toEqual(["registry.total"]);
  });
});

function find(facts: ReturnType<typeof factsFromScans>, id: string) {
  const f = facts.find((x) => x.id === id);
  if (!f) throw new Error(`no fact ${id}`);
  return f;
}
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/facts.test.ts`
Expected: FAIL — cannot resolve `./facts`.

- [ ] **Step 3: Implement `src/lib/studio/facts.ts`**

```ts
import { getDb } from "@/lib/db";
import { riskLevelFromScore, type Scan } from "@/lib/types";
import type { Fact } from "./pack";

export interface FactPack {
  id: string;
  generatedAt: string;
  facts: Fact[];
}

/**
 * Turn scan rows into the closed set of numbers copy is allowed to use.
 *
 * Pure on purpose: the database call lives in buildFactPack, so this is the part
 * under test. Bands come from riskLevelFromScore — the thresholds exist once.
 */
export function factsFromScans(
  scans: Scan[],
  siteCount: number,
  now: string,
): Fact[] {
  const facts: Fact[] = [
    {
      id: "registry.total",
      label: "sites in the registry",
      value: siteCount,
      subject: null,
      source: "site_registry row count",
    },
  ];
  if (scans.length === 0) return facts;

  const scoreOf = (s: Scan) => s.toxicity_score;
  const sorted = [...scans].sort((a, b) => scoreOf(b) - scoreOf(a));
  const worst = sorted[0];
  const best = sorted[sorted.length - 1];
  const total = scans.length;
  const avg = Math.round(scans.reduce((n, s) => n + scoreOf(s), 0) / total);

  const bands = { low: 0, medium: 0, high: 0 };
  const categories = new Map<string, number>();
  let highFindings = 0;
  for (const s of scans) {
    bands[riskLevelFromScore(scoreOf(s))] += 1;
    for (const f of s.findings_json?.findings ?? []) {
      categories.set(f.category, (categories.get(f.category) ?? 0) + 1);
      if (f.severity === "high") highFindings += 1;
    }
  }

  facts.push(
    {
      id: "scans.total",
      label: "documents scanned",
      value: total,
      subject: null,
      source: "scans row count",
    },
    {
      id: "scans.avgScore",
      label: "average toxicity score",
      value: avg,
      subject: null,
      source: "mean of scans.toxicity_score",
    },
    {
      id: "scans.band.high",
      label: "scans in the high band",
      value: bands.high,
      subject: null,
      source: "scans.toxicity_score >= 67",
    },
    {
      id: "scans.band.medium",
      label: "scans in the medium band",
      value: bands.medium,
      subject: null,
      source: "scans.toxicity_score 34-66",
    },
    {
      id: "scans.band.low",
      label: "scans in the low band",
      value: bands.low,
      subject: null,
      source: "scans.toxicity_score <= 33",
    },
    {
      id: "scans.worst",
      label: "highest toxicity score",
      value: scoreOf(worst),
      subject: domainOf(worst),
      source: `scans.id ${worst.id}`,
    },
    {
      id: "scans.best",
      label: "lowest toxicity score",
      value: scoreOf(best),
      subject: domainOf(best),
      source: `scans.id ${best.id}`,
    },
    {
      id: "findings.high",
      label: "high-severity clauses found",
      value: highFindings,
      subject: null,
      source: "findings_json.findings[].severity = high",
    },
  );

  const ranked = [...categories.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  ranked.slice(0, 3).forEach(([category, count], i) => {
    facts.push({
      id: `findings.top${i + 1}`,
      label: "documents containing this clause type",
      value: count,
      subject: category,
      source: "findings_json.findings[].category frequency",
    });
  });

  void now; // reserved: dated facts land here once the calendar mode needs them
  return facts;
}

/** Facts for one scan, for the from-scan mode. */
export function factsFromScan(scan: Scan): Fact[] {
  const findings = scan.findings_json?.findings ?? [];
  const counts = { low: 0, medium: 0, high: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return [
    {
      id: "scan.score",
      label: "toxicity score",
      value: scan.toxicity_score,
      subject: domainOf(scan),
      source: `scans.id ${scan.id}`,
    },
    {
      id: "scan.findings",
      label: "clauses flagged",
      value: findings.length,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
    {
      id: "scan.findings.high",
      label: "high-severity clauses",
      value: counts.high,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
    {
      id: "scan.findings.medium",
      label: "medium-severity clauses",
      value: counts.medium,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
    {
      id: "scan.findings.low",
      label: "low-severity clauses",
      value: counts.low,
      subject: domainOf(scan),
      source: `scans.id ${scan.id} findings_json`,
    },
  ];
}

/**
 * Read the database and build the pack. When `scanId` is given the per-scan
 * facts are appended, so a from-scan post can cite both its own numbers and the
 * corpus it sits in.
 */
export async function buildFactPack(opts?: {
  scanId?: string;
}): Promise<FactPack> {
  const db = getDb();
  const now = new Date().toISOString();
  const [scans, counts] = await Promise.all([
    db.listAllScans(),
    db.countSiteEntries(),
  ]);
  const facts = factsFromScans(scans, counts.total, now);
  if (opts?.scanId) {
    const scan = await db.getScanById(opts.scanId);
    if (!scan) throw new Error(`no scan ${opts.scanId}`);
    facts.push(...factsFromScan(scan));
  }
  return { id: `fp_${now}`, generatedAt: now, facts };
}

function domainOf(scan: Scan): string {
  try {
    return new URL(scan.base_url).hostname.replace(/^www\./, "");
  } catch {
    return scan.base_url;
  }
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/facts.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/studio/facts.ts src/lib/studio/facts.test.ts
git commit -m "feat: grounded fact pack from scan data"
```

---

### Task 7: The grounding validator and the brand linter

Two gates, both blocking. `validateGrounding` rejects any number in the copy
that is not in the fact pack (or on the small whitelist). `lintPack` enforces the
brand rules that a human reviewer would otherwise have to remember.

**Files:**
- Create: `src/lib/studio/validate.ts`
- Create: `src/lib/studio/validate.test.ts`

**Interfaces:**
- Consumes: `ContentPack`, `ContentItem`, `Fact` from `./pack`; `CUTS` from `./render/tokens`.
- Produces: `export interface Violation { code: string; message: string; itemIndex: number | null }`, `export function validateGrounding(text: string, facts: Fact[]): Violation[]`, `export function lintPack(pack: ContentPack): Violation[]`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/studio/validate.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateGrounding, lintPack } from "./validate";
import type { ContentPack, Fact } from "./pack";

const facts: Fact[] = [
  {
    id: "scans.total",
    label: "documents scanned",
    value: 412,
    subject: null,
    source: "scans row count",
  },
  {
    id: "scans.worst",
    label: "highest toxicity score",
    value: 82,
    subject: "alpha.com",
    source: "scans.id s1",
  },
];

describe("validateGrounding", () => {
  it("accepts copy whose numbers are all facts", () => {
    expect(
      validateGrounding("412 documents read. The worst scored 82.", facts),
    ).toEqual([]);
  });

  it("rejects a fabricated statistic", () => {
    const v = validateGrounding("9 out of 10 policies hide this.", facts);
    expect(v).toHaveLength(1);
    expect(v[0].code).toBe("ungrounded-number");
    expect(v[0].message).toContain("9");
  });

  it("allows a four-digit year", () => {
    expect(validateGrounding("Updated in 2026.", facts)).toEqual([]);
  });

  it("allows the fixed band edges", () => {
    expect(
      validateGrounding("Bands are 0-33, 34-66 and 67-100.", facts),
    ).toEqual([]);
  });

  it("allows a slide ordinal up to 10", () => {
    expect(validateGrounding("3 of 7", facts)).toEqual([]);
  });

  it("allows a percentage that matches a fact", () => {
    expect(validateGrounding("82% flagged", facts)).toEqual([]);
  });

  it("rejects a percentage that matches nothing", () => {
    expect(validateGrounding("74% flagged", facts)).toHaveLength(1);
  });

  it("ignores numbers inside a domain", () => {
    expect(validateGrounding("Read web3.example.com's terms.", facts)).toEqual(
      [],
    );
  });
});

function pack(over: Partial<ContentPack> = {}): ContentPack {
  return {
    slug: "2026-08-31-p",
    createdAt: "2026-08-31T00:00:00.000Z",
    brief: "b",
    locale: "en",
    factPackId: "fp_1",
    facts,
    items: [
      {
        platform: "instagram",
        template: "ig-post",
        cut: "dark",
        caption: "82 out of 100. That is what alpha.com's terms scored.",
        hashtags: ["#privacy", "#terms"],
        altText: "Score card reading 82",
        slides: [{ index: 0, headline: "82 / 100", factIds: ["scans.worst"] }],
        plate: null,
      },
    ],
    ...over,
  };
}

describe("lintPack", () => {
  it("passes a clean pack", () => {
    expect(lintPack(pack())).toEqual([]);
  });

  it("flags an ungrounded number in a caption", () => {
    const p = pack();
    p.items[0].caption = "Nine out of 10 sites — 91% — do this.";
    expect(lintPack(p).map((v) => v.code)).toContain("ungrounded-number");
  });

  it("flags missing alt text", () => {
    const p = pack();
    p.items[0].altText = "   ";
    expect(lintPack(p).map((v) => v.code)).toContain("missing-alt");
  });

  it("flags more than 8 hashtags", () => {
    const p = pack();
    p.items[0].hashtags = Array.from({ length: 9 }, (_, i) => `#t${i}`);
    expect(lintPack(p).map((v) => v.code)).toContain("hashtag-count");
  });

  it("flags a hashtag without a hash or with a space", () => {
    const p = pack();
    p.items[0].hashtags = ["privacy", "#two words"];
    expect(lintPack(p).filter((v) => v.code === "hashtag-format")).toHaveLength(
      2,
    );
  });

  it("flags a legal claim", () => {
    const p = pack();
    p.items[0].caption = "This clause is illegal and unenforceable.";
    expect(lintPack(p).map((v) => v.code)).toContain("legal-claim");
  });

  it("flags hype punctuation and emoji sirens", () => {
    const p = pack();
    p.items[0].caption = "SHOCKING!! 🚨 what they hide";
    const codes = lintPack(p).map((v) => v.code);
    expect(codes).toContain("hype");
  });

  it("flags a headline too long to fit the plate", () => {
    const p = pack();
    p.items[0].slides[0].headline = "word ".repeat(40).trim();
    expect(lintPack(p).map((v) => v.code)).toContain("headline-too-long");
  });

  it("flags a slide citing a fact id that is not in the pack", () => {
    const p = pack();
    p.items[0].slides[0].factIds = ["scans.nope"];
    expect(lintPack(p).map((v) => v.code)).toContain("unknown-fact");
  });

  it("flags a plate on a template that has no plate region", () => {
    const p = pack();
    p.items[0].template = "ig-carousel";
    p.items[0].plate = {
      direction: "paper-texture",
      prompt: "p",
      assetName: "plate-0.png",
      accent: "brand",
    };
    expect(lintPack(p).map((v) => v.code)).toContain("plate-not-allowed");
  });

  it("flags an Arabic pack whose caption has no Arabic", () => {
    const p = pack({ locale: "ar" });
    expect(lintPack(p).map((v) => v.code)).toContain("locale-mismatch");
  });
});
```

Note the two-accent rule at the end of the lint list: it is the only check that
looks across a whole item rather than at one string, and it is the reason
`Slide.accent` exists in the schema.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/validate.test.ts`
Expected: FAIL — cannot resolve `./validate`.

- [ ] **Step 3: Implement `src/lib/studio/validate.ts`**

```ts
import type { ContentItem, ContentPack, Fact } from "./pack";
import { plateAllowed } from "./render/templates";

export interface Violation {
  code: string;
  message: string;
  itemIndex: number | null;
}

/** Numbers that are structural, not claims: years, band edges, ordinals. */
const STRUCTURAL = new Set([0, 33, 34, 66, 67, 100]);
const MAX_ORDINAL = 10;
const MAX_HASHTAGS = 8;
/** Roughly two lines of a 1080px headline at the template's largest size. */
const MAX_HEADLINE_CHARS = 70;

const LEGAL_CLAIM =
  /\b(illegal|unlawful|unenforceable|criminal|sue|lawsuit|violat(?:es|ion) of the law|breaks the law)\b/i;
const HYPE = /(!!|\?!|🚨|😱|🔥|\bSHOCKING\b|\bINSANE\b|\bmust see\b)/i;
const ARABIC = /[؀-ۿ]/;

/**
 * Every number in `text` must be a fact value, a year, a band edge or a small
 * ordinal. This is the guard that lets us name real companies: the model chooses
 * the words, never the figures.
 */
export function validateGrounding(text: string, facts: Fact[]): Violation[] {
  const allowed = new Set<number>(STRUCTURAL);
  for (const f of facts) allowed.add(f.value);

  const violations: Violation[] = [];
  // Skip numbers glued to letters or dots (domains, versions, file names).
  const re = /(?<![A-Za-z0-9._-])(\d[\d,]*)(?![A-Za-z0-9._-])/g;
  for (const match of text.matchAll(re)) {
    const raw = match[1];
    const n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    if (allowed.has(n)) continue;
    if (n >= 1900 && n <= 2100 && raw.length === 4) continue; // a year
    if (n >= 1 && n <= MAX_ORDINAL) continue; // slide 3 of 7
    violations.push({
      code: "ungrounded-number",
      message: `"${raw}" is not in the fact pack. Every figure must come from the database.`,
      itemIndex: null,
    });
  }
  return violations;
}

/** All the brand and voice rules, in one blocking pass. */
export function lintPack(pack: ContentPack): Violation[] {
  const out: Violation[] = [];
  const factIds = new Set(pack.facts.map((f) => f.id));

  pack.items.forEach((item, i) => {
    const at = (code: string, message: string) =>
      out.push({ code, message, itemIndex: i });

    const prose = [item.caption, ...item.slides.map((s) => s.headline)].join(
      "\n",
    );

    for (const v of validateGrounding(prose, pack.facts)) {
      out.push({ ...v, itemIndex: i });
    }

    if (!item.altText.trim()) {
      at("missing-alt", "Alt text is required on every rendered item.");
    }
    if (item.hashtags.length > MAX_HASHTAGS) {
      at(
        "hashtag-count",
        `${item.hashtags.length} hashtags; ${MAX_HASHTAGS} is the cap.`,
      );
    }
    for (const tag of item.hashtags) {
      if (!/^#[\p{L}\p{N}_]+$/u.test(tag)) {
        at("hashtag-format", `"${tag}" is not a single-word hashtag.`);
      }
    }
    if (LEGAL_CLAIM.test(prose)) {
      at(
        "legal-claim",
        "We report what the document says; we never call a clause illegal.",
      );
    }
    if (HYPE.test(prose)) {
      at("hype", "Calm and factual. No sirens, no double punctuation.");
    }
    for (const slide of item.slides) {
      if (slide.headline.length > MAX_HEADLINE_CHARS) {
        at(
          "headline-too-long",
          `Slide ${slide.index} headline is ${slide.headline.length} chars; ${MAX_HEADLINE_CHARS} fits.`,
        );
      }
      for (const id of slide.factIds) {
        if (!factIds.has(id)) {
          at("unknown-fact", `Slide ${slide.index} cites unknown fact "${id}".`);
        }
      }
    }
    if (item.plate && !plateAllowed(item.template)) {
      at(
        "plate-not-allowed",
        `Template ${item.template} has no plate region — the image would cover type.`,
      );
    }
    if (pack.locale === "ar" && !ARABIC.test(prose)) {
      at(
        "locale-mismatch",
        "Arabic pack with no Arabic copy. Arabic is written, not converted.",
      );
    }
    if (countAccents(item) > 1) {
      at("two-accents", "One accent per composition. Pick teal, amber or red.");
    }
  });

  return out;
}

/**
 * Red is the mark and the high finding. A plate accent plus a severity chip in a
 * different chroma is two accents, which is one too many.
 */
function countAccents(item: ContentItem): number {
  const accents = new Set<string>();
  if (item.plate?.accent) accents.add(item.plate.accent);
  for (const slide of item.slides) {
    if (slide.accent) accents.add(slide.accent);
  }
  return accents.size;
}
```

`plateAllowed` belongs to the registry, which Task 9 builds. Rather than let the
typecheck stay red across two tasks, create `src/lib/studio/render/templates.ts`
now containing only

```ts
import type { TemplateId } from "../pack";

/** Templates whose layout reserves a region a generated plate may occupy. */
const PLATE_REGIONS = new Set<TemplateId>([
  "ig-post",
  "ig-portrait",
  "ig-story",
  "x-card",
  "reddit-image",
  "short-cover",
]);

export function plateAllowed(template: TemplateId): boolean {
  return PLATE_REGIONS.has(template);
}
```

Task 9 adds the registry to this same file, and re-derives `plateAllowed` from
it — at which point the `PLATE_REGIONS` set above is deleted, not kept. The six
ids listed here are exactly the six the registry will flag `plate: true`.

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/validate.test.ts`
Expected: PASS, 8 grounding tests + 11 lint tests.

- [ ] **Step 5: Run the whole suite and typecheck**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/studio/validate.ts src/lib/studio/validate.test.ts src/lib/studio/render/templates.ts
git commit -m "feat: grounding validator and brand linter"
```

---

### Task 8: Render primitives

Everything the templates draw with. Canvas 2D, browser-only (`ctx.filter` and
`measureText` need a real canvas), so nothing here is imported by a server
module. The two pure functions get unit tests against a stub context; the drawing
functions are verified in the browser in Task 11.

**Files:**
- Create: `src/lib/studio/render/primitives.ts`
- Create: `src/lib/studio/render/primitives.test.ts`

**Interfaces:**
- Consumes: `CutTokens`, `RADIUS`, `fontSans`, `fontMono`, `headlineTracking`, `bandColor` from `./tokens`.
- Produces: `wrapText`, `fitFontSize`, `drawRule`, `drawMark`, `drawDial`, `drawChip`, `drawPlate`, `drawGrid`, `drawFooter`, `roundRect`, and `export interface Region { x: number; y: number; w: number; h: number }`.

- [ ] **Step 1: Write the failing test for the two measurable functions**

Create `src/lib/studio/render/primitives.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { wrapText, fitFontSize } from "./primitives";

/**
 * A stub 2D context: every glyph is 10px wide at 100px font size, scaling
 * linearly. Enough to test wrapping and fitting without a real canvas.
 */
function stubCtx() {
  let size = 100;
  return {
    get font() {
      return `${size}px X`;
    },
    set font(v: string) {
      size = Number(/(\d+(?:\.\d+)?)px/.exec(v)?.[1] ?? 100);
    },
    measureText(text: string) {
      return { width: text.length * (size / 10) };
    },
  } as unknown as CanvasRenderingContext2D;
}

describe("wrapText", () => {
  it("returns one line when the text fits", () => {
    expect(wrapText(stubCtx(), "abc def", 1000)).toEqual(["abc def"]);
  });

  it("breaks on spaces, never mid-word", () => {
    // 10px per char at font size 100 → "abcd" is 40px.
    const lines = wrapText(stubCtx(), "abcd efgh ijkl", 90);
    expect(lines).toEqual(["abcd efgh", "ijkl"]);
  });

  it("keeps a word that cannot fit on its own line", () => {
    expect(wrapText(stubCtx(), "abcdefghijklmnop", 50)).toEqual([
      "abcdefghijklmnop",
    ]);
  });

  it("honours an explicit newline", () => {
    expect(wrapText(stubCtx(), "abc\ndef", 1000)).toEqual(["abc", "def"]);
  });

  it("collapses runs of whitespace", () => {
    expect(wrapText(stubCtx(), "abc   def", 1000)).toEqual(["abc def"]);
  });
});

describe("fitFontSize", () => {
  it("returns the requested size when the text already fits", () => {
    const fit = fitFontSize(stubCtx(), "abcd", {
      max: 100,
      min: 40,
      width: 1000,
      height: 1000,
      lineHeight: 1.1,
      font: (px) => `${px}px X`,
    });
    expect(fit.size).toBe(100);
    expect(fit.lines).toEqual(["abcd"]);
  });

  it("shrinks until the block fits the box", () => {
    const fit = fitFontSize(stubCtx(), "abcdefghij abcdefghij", {
      max: 100,
      min: 10,
      width: 100,
      height: 120,
      lineHeight: 1.1,
      font: (px) => `${px}px X`,
    });
    expect(fit.size).toBeLessThan(100);
    expect(fit.lines.length * fit.size * 1.1).toBeLessThanOrEqual(120);
  });

  it("never goes below the minimum, even if it overflows", () => {
    const fit = fitFontSize(stubCtx(), "abcdefghij".repeat(20), {
      max: 100,
      min: 24,
      width: 100,
      height: 100,
      lineHeight: 1.1,
      font: (px) => `${px}px X`,
    });
    expect(fit.size).toBe(24);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/render/primitives.test.ts`
Expected: FAIL — cannot resolve `./primitives`.

- [ ] **Step 3: Implement the measuring half of `primitives.ts`**

```ts
import {
  RADIUS,
  fontMono,
  type CutTokens,
} from "./tokens";

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Greedy wrap on whitespace. Never breaks a word: a headline is not a paragraph. */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

export interface FitOpts {
  max: number;
  min: number;
  width: number;
  height: number;
  lineHeight: number;
  font: (px: number) => string;
}

/**
 * Largest font size at which `text` wraps inside the box. Steps down by 2px:
 * the templates are fixed-size, so the loop is bounded and cheap, and stepping
 * beats binary search because the caller wants the wrapped lines back too.
 */
export function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: FitOpts,
): { size: number; lines: string[] } {
  let size = opts.max;
  let lines: string[] = [];
  while (size >= opts.min) {
    ctx.font = opts.font(size);
    lines = wrapText(ctx, text, opts.width);
    if (lines.length * size * opts.lineHeight <= opts.height) {
      return { size, lines };
    }
    size -= 2;
  }
  ctx.font = opts.font(opts.min);
  return { size: opts.min, lines: wrapText(ctx, text, opts.width) };
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/render/primitives.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Append the drawing half of `primitives.ts`**

```ts
/** A rounded rectangle path. Radii come from the one radius scale. */
export function roundRect(
  ctx: CanvasRenderingContext2D,
  r: Region,
  radius: number,
): void {
  const rr = Math.min(radius, r.w / 2, r.h / 2);
  ctx.beginPath();
  ctx.moveTo(r.x + rr, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rr);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rr);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rr);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rr);
  ctx.closePath();
}

/**
 * A 1px hairline that fades at both ends — the app's .rule-x. Groups things
 * without wrapping them in a box.
 */
export function drawRule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  tokens: CutTokens,
): void {
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, "transparent");
  grad.addColorStop(0.12, tokens.hairline);
  grad.addColorStop(0.88, tokens.hairline);
  grad.addColorStop(1, "transparent");
  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, 1);
  ctx.restore();
}

/**
 * The mark, drawn from the 32-unit grid in brand/BRAND-GUIDELINES.md §2:
 * staff 3.4 × 26 with fully rounded caps, pennant 16.6 × 16.4 top-weighted,
 * 5u swallowtail with a softened apex. `size` is the grid's edge in pixels.
 */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tokens: CutTokens,
): void {
  const u = size / 32;
  ctx.save();
  ctx.translate(x, y);

  // Staff: ink on paper, paper on ink — never red.
  const staffW = 3.4 * u;
  ctx.fillStyle = tokens.fg;
  roundRect(
    ctx,
    { x: 3 * u, y: 3 * u, w: staffW, h: 26 * u },
    staffW / 2,
  );
  ctx.fill();

  // Pennant: always Flag Red for the cut.
  const left = 3 * u + staffW;
  const top = 3.6 * u;
  const right = left + 16.6 * u;
  const bottom = top + 16.4 * u;
  const notch = 5 * u;
  ctx.fillStyle = tokens.brand;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right - notch, (top + bottom) / 2);
  ctx.quadraticCurveTo(
    right - notch + 0.6 * u,
    (top + bottom) / 2,
    right,
    bottom,
  );
  ctx.lineTo(left, bottom);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * The score dial. dash = score / 100 × 2πr — the same arithmetic the social
 * templates document, so a rendered card and a hand-edited SVG agree.
 */
export function drawDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  score: number,
  color: string,
  tokens: CutTokens,
): void {
  const width = Math.max(8, r * 0.09);
  ctx.save();
  ctx.lineWidth = width;
  ctx.lineCap = "butt";

  ctx.strokeStyle = tokens.muted;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(
    cx,
    cy,
    r,
    -Math.PI / 2,
    -Math.PI / 2 + (Math.max(0, Math.min(100, score)) / 100) * Math.PI * 2,
  );
  ctx.stroke();
  ctx.restore();
}

/** A full-pill chip. Filled chips carry white text — the palette guarantees AA. */
export function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  fill: string,
  fg: string,
  px = 26,
): number {
  ctx.save();
  ctx.font = fontMono(500, px);
  const padX = px * 0.85;
  const h = px * 1.9;
  const w = ctx.measureText(label).width + padX * 2;
  roundRect(ctx, { x, y, w, h }, h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + padX, y + h / 2 + 1);
  ctx.restore();
  return w;
}

/**
 * A generated image, disciplined into the system: greyscaled, multiplied to the
 * ink hue, one accent screened over it, capped at 55% and finished with a scrim
 * so type stays legible. A plate can never introduce a fourth chroma, and it
 * never carries text — the templates draw all type themselves.
 */
export function drawPlate(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  region: Region,
  tokens: CutTokens,
  accent: string,
): void {
  ctx.save();
  roundRect(ctx, region, RADIUS.surface);
  ctx.clip();

  ctx.globalAlpha = 0.55;
  ctx.filter = "grayscale(1) contrast(1.08)";
  ctx.drawImage(image, region.x, region.y, region.w, region.h);
  ctx.filter = "none";

  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = tokens.fg;
  ctx.fillRect(region.x, region.y, region.w, region.h);

  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = accent;
  ctx.fillRect(region.x, region.y, region.w, region.h);

  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  const scrim = ctx.createLinearGradient(
    region.x,
    region.y,
    region.x,
    region.y + region.h,
  );
  scrim.addColorStop(0, hexA(tokens.bg, 0.72));
  scrim.addColorStop(0.55, hexA(tokens.bg, 0.28));
  scrim.addColorStop(1, hexA(tokens.bg, 0.72));
  ctx.fillStyle = scrim;
  ctx.fillRect(region.x, region.y, region.w, region.h);
  ctx.restore();
}

/** Grid furniture: 40px, felt not read. */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tokens: CutTokens,
): void {
  ctx.save();
  ctx.strokeStyle = hexA(tokens.fg, 0.045);
  ctx.lineWidth = 1;
  for (let x = 40; x < w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 40; y < h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** The footer rail: mark, ITSFLAG.COM, and an optional right-hand label. */
export function drawFooter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  tokens: CutTokens,
  rightLabel?: string,
): void {
  const y = h - pad - 30;
  drawMark(ctx, pad, y - 4, 34, tokens);
  ctx.save();
  ctx.font = fontMono(500, 22);
  ctx.fillStyle = tokens.subtext;
  ctx.textBaseline = "middle";
  ctx.fillText("ITSFLAG.COM", pad + 48, y + 14);
  if (rightLabel) {
    const width = ctx.measureText(rightLabel).width;
    ctx.fillText(rightLabel, w - pad - width, y + 14);
  }
  ctx.restore();
}

/** #RRGGBB → rgba(), so tokens can be used at partial opacity. */
export function hexA(hex: string, alpha: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
```

- [ ] **Step 6: Typecheck and run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/render/primitives.ts src/lib/studio/render/primitives.test.ts
git commit -m "feat: canvas render primitives"
```

---

### Task 9: The template registry and the four square formats

The registry is the contract every template and the whole UI reads: id, platform,
pixel size, whether it takes many slides, whether it has a plate region. This
task adds the registry plus the 1080 × 1080 family — `score-card`, `statement`,
`ig-post` — and the shared frame they all draw first.

**Files:**
- Modify: `src/lib/studio/render/templates.ts` (currently only `plateAllowed`)
- Create: `src/lib/studio/render/frame.ts`
- Create: `src/lib/studio/render/templates/score-card.ts`
- Create: `src/lib/studio/render/templates/statement.ts`
- Create: `src/lib/studio/render/templates/ig-post.ts`
- Create: `src/lib/studio/render/templates.test.ts`

**Interfaces:**
- Consumes: everything from `./primitives` and `./tokens`; `ContentItem`, `ContentPack`, `Slide`, `TemplateId`, `Platform` from `../pack`.
- Produces:
  ```ts
  export interface RenderInput {
    pack: ContentPack;
    item: ContentItem;
    slide: Slide;
    tokens: CutTokens;
    /** Loaded plate bitmap, or null when the item has none. */
    plate: CanvasImageSource | null;
  }
  export type TemplateDraw = (
    ctx: CanvasRenderingContext2D,
    size: { w: number; h: number },
    input: RenderInput,
  ) => void;
  export interface TemplateSpec {
    id: TemplateId;
    platform: Platform;
    label: string;
    w: number;
    h: number;
    /** True when the template renders one image per slide. */
    multiSlide: boolean;
    plate: boolean;
    draw: TemplateDraw;
  }
  export const TEMPLATES: Record<TemplateId, TemplateSpec>;
  export function templatesFor(platform: Platform): TemplateSpec[];
  ```

- [ ] **Step 1: Write the failing registry test**

Create `src/lib/studio/render/templates.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { TEMPLATES, templatesFor, plateAllowed } from "./templates";
import { TEMPLATE_IDS, PLATFORMS } from "../pack";

describe("TEMPLATES", () => {
  it("has an entry for every declared template id, keyed by its own id", () => {
    for (const id of TEMPLATE_IDS) {
      expect(TEMPLATES[id]?.id).toBe(id);
    }
    expect(Object.keys(TEMPLATES)).toHaveLength(TEMPLATE_IDS.length);
  });

  it("ships the exact platform pixel sizes", () => {
    expect([TEMPLATES["ig-post"].w, TEMPLATES["ig-post"].h]).toEqual([
      1080, 1080,
    ]);
    expect([TEMPLATES["ig-portrait"].w, TEMPLATES["ig-portrait"].h]).toEqual([
      1080, 1350,
    ]);
    expect([TEMPLATES["ig-story"].w, TEMPLATES["ig-story"].h]).toEqual([
      1080, 1920,
    ]);
    expect([TEMPLATES["x-card"].w, TEMPLATES["x-card"].h]).toEqual([1600, 900]);
    expect([
      TEMPLATES["reddit-image"].w,
      TEMPLATES["reddit-image"].h,
    ]).toEqual([1200, 630]);
    expect([TEMPLATES["li-doc"].w, TEMPLATES["li-doc"].h]).toEqual([1200, 1500]);
    expect([
      TEMPLATES["short-cover"].w,
      TEMPLATES["short-cover"].h,
    ]).toEqual([1080, 1920]);
  });

  it("uses a platform every template can be filed under", () => {
    for (const spec of Object.values(TEMPLATES)) {
      expect(PLATFORMS).toContain(spec.platform);
    }
  });

  it("marks only the multi-slide templates as multiSlide", () => {
    const many = Object.values(TEMPLATES)
      .filter((t) => t.multiSlide)
      .map((t) => t.id)
      .sort();
    expect(many).toEqual(["ig-carousel", "li-doc", "x-thread-card"]);
  });

  it("agrees with plateAllowed", () => {
    for (const spec of Object.values(TEMPLATES)) {
      expect(spec.plate).toBe(plateAllowed(spec.id));
    }
  });

  it("lists templates per platform", () => {
    expect(templatesFor("instagram").map((t) => t.id)).toEqual([
      "ig-post",
      "ig-portrait",
      "ig-carousel",
      "ig-story",
      "score-card",
      "statement",
    ]);
    expect(templatesFor("reddit").map((t) => t.id)).toEqual(["reddit-image"]);
  });

  it("gives every template a human label", () => {
    for (const spec of Object.values(TEMPLATES)) {
      expect(spec.label.length).toBeGreaterThan(2);
    }
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/render/templates.test.ts`
Expected: FAIL — `TEMPLATES` is not exported.

- [ ] **Step 3: Write the shared frame, `src/lib/studio/render/frame.ts`**

```ts
import { drawFooter, drawGrid, drawPlate, type Region } from "./primitives";
import { bandColor, type CutTokens } from "./tokens";
import type { RenderInput } from "./templates";

/** Padding scales with the smaller edge, so every format breathes the same. */
export function padFor(w: number, h: number): number {
  return Math.round(Math.min(w, h) * 0.074);
}

/**
 * Ground, grid, optional plate, footer. Every template calls this first and then
 * draws only type, so the plate can never end up over a headline.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  size: { w: number; h: number },
  input: RenderInput,
  plateRegion: Region | null,
  rightLabel?: string,
): number {
  const { tokens } = input;
  ctx.fillStyle = tokens.bg;
  ctx.fillRect(0, 0, size.w, size.h);
  drawGrid(ctx, size.w, size.h, tokens);

  if (plateRegion && input.plate) {
    drawPlate(
      ctx,
      input.plate,
      plateRegion,
      tokens,
      accentColor(input, tokens),
    );
  }

  const pad = padFor(size.w, size.h);
  drawFooter(ctx, size.w, size.h, pad, tokens, rightLabel);
  return pad;
}

/** The one accent this composition is allowed. Defaults to the mark's red. */
export function accentColor(input: RenderInput, tokens: CutTokens): string {
  const named = input.slide.accent ?? input.item.plate?.accent ?? "brand";
  if (named === "brand") return tokens.brand;
  if (named === "low") return tokens.low;
  if (named === "medium") return tokens.medium;
  return tokens.high;
}

/** Severity colour for a slide that carries a score. */
export function scoreColor(input: RenderInput): string {
  return input.slide.score === undefined
    ? accentColor(input, input.tokens)
    : bandColor(input.slide.score, input.item.cut);
}
```

- [ ] **Step 4: Write `src/lib/studio/render/templates/score-card.ts`**

The product's actual output, and the highest-value format. Score, dial and band
chip move together — all three read from `slide.score`, so they cannot disagree
the way the hand-edited SVG can.

```ts
import { riskLevelFromScore } from "@/lib/types";
import { drawChip, drawDial, drawRule, fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { drawFrame, scoreColor } from "../frame";
import type { TemplateDraw } from "../templates";

const BAND_LABEL = {
  low: "LOW RISK",
  medium: "MEDIUM RISK",
  high: "HIGH RISK",
} as const;

export const drawScoreCard: TemplateDraw = (ctx, size, input) => {
  const { tokens, slide, item } = input;
  const pad = drawFrame(ctx, size, input, null, item.platform.toUpperCase());
  const score = slide.score ?? 0;
  const color = scoreColor(input);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "TOXICITY SCORE", pad, pad + 24);

  const cx = size.w / 2;
  const cy = size.h * 0.42;
  const r = Math.min(size.w, size.h) * 0.21;
  drawDial(ctx, cx, cy, r, score, color, tokens);

  ctx.textAlign = "center";
  ctx.fillStyle = tokens.fg;
  ctx.font = fontMono(500, r * 0.95);
  ctx.textBaseline = "middle";
  ctx.fillText(String(score), cx, cy + 2);
  ctx.font = fontMono(500, r * 0.2);
  ctx.fillStyle = tokens.subtext;
  ctx.fillText("/ 100", cx, cy + r * 0.62);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const label = BAND_LABEL[riskLevelFromScore(score)];
  ctx.font = fontMono(500, 26);
  const chipW = ctx.measureText(label).width + 26 * 1.7;
  drawChip(
    ctx,
    cx - chipW / 2,
    cy + r + 40,
    label,
    color,
    "#FFFFFF",
  );

  drawRule(ctx, pad, size.h - pad - 150, size.w - pad * 2, tokens);

  const fit = fitFontSize(ctx, slide.headline, {
    max: 58,
    min: 30,
    width: size.w - pad * 2,
    height: 130,
    lineHeight: 1.15,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  fit.lines.forEach((line, i) => {
    ctx.fillText(
      line,
      pad,
      size.h - pad - 110 + (i + 1) * fit.size * 1.15,
    );
  });
  ctx.letterSpacing = "0px";
};
```

`ctx.letterSpacing` is Chrome-only and the studio is a Chrome-targeted internal
tool; when it is unsupported the assignment is ignored and type renders at
default tracking, which is a cosmetic difference, not a break.

- [ ] **Step 5: Write `src/lib/studio/render/templates/statement.ts`**

One clause, quoted, on paper. The counterweight to the score card in the feed
rhythm — alternate the two so a grid of nine does not read as one dark rectangle.

```ts
import { drawRule, fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { accentColor, drawFrame } from "../frame";
import type { TemplateDraw } from "../templates";

export const drawStatement: TemplateDraw = (ctx, size, input) => {
  const { tokens, slide } = input;
  const pad = drawFrame(ctx, size, input, null);
  const accent = accentColor(input, tokens);

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "WHAT IT SAYS", pad, pad + 24);

  // The accent is one 4px stub against the quote, not a red word in the type.
  ctx.fillStyle = accent;
  ctx.fillRect(pad, pad + 70, 64, 4);

  const box = { w: size.w - pad * 2, h: size.h * 0.46 };
  const fit = fitFontSize(ctx, slide.quote ?? slide.headline, {
    max: 92,
    min: 40,
    width: box.w,
    height: box.h,
    lineHeight: 1.14,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  const top = pad + 150;
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, pad, top + (i + 1) * fit.size * 1.14);
  });
  ctx.letterSpacing = "0px";

  if (slide.body) {
    const ruleY = top + fit.lines.length * fit.size * 1.14 + 48;
    drawRule(ctx, pad, ruleY, box.w, tokens);
    const body = fitFontSize(ctx, slide.body, {
      max: 34,
      min: 24,
      width: box.w,
      height: 140,
      lineHeight: 1.42,
      font: (px) => fontSans(400, px, input.pack.locale),
    });
    ctx.fillStyle = tokens.subtext;
    ctx.font = fontSans(400, body.size, input.pack.locale);
    body.lines.forEach((line, i) => {
      ctx.fillText(line, pad, ruleY + 40 + (i + 1) * body.size * 1.42);
    });
  }
};
```

- [ ] **Step 6: Write `src/lib/studio/render/templates/ig-post.ts`**

The one square format with a plate region: image in the top 46%, type below it,
never over it.

```ts
import { drawRule, fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { accentColor, drawFrame, padFor } from "../frame";
import type { TemplateDraw } from "../templates";

export const drawIgPost: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: pad,
    y: pad + 56,
    w: size.w - pad * 2,
    h: Math.round(size.h * 0.4),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, pad + 24);

  const top = plateRegion.y + plateRegion.h + 56;
  const fit = fitFontSize(ctx, slide.headline, {
    max: 76,
    min: 38,
    width: size.w - pad * 2,
    height: size.h * 0.24,
    lineHeight: 1.14,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, pad, top + (i + 1) * fit.size * 1.14);
  });
  ctx.letterSpacing = "0px";

  let y = top + fit.lines.length * fit.size * 1.14 + 34;
  if (slide.body) {
    drawRule(ctx, pad, y, size.w - pad * 2, tokens);
    y += 40;
    const body = fitFontSize(ctx, slide.body, {
      max: 32,
      min: 24,
      width: size.w - pad * 2,
      height: size.h - y - pad - 90,
      lineHeight: 1.45,
      font: (px) => fontSans(400, px, input.pack.locale),
    });
    ctx.fillStyle = tokens.subtext;
    ctx.font = fontSans(400, body.size, input.pack.locale);
    body.lines.forEach((line, i) => {
      ctx.fillText(line, pad, y + (i + 1) * body.size * 1.45);
    });
  } else {
    ctx.fillStyle = accentColor(input, tokens);
    ctx.fillRect(pad, y, 64, 4);
  }
};
```

- [ ] **Step 7: Rewrite `src/lib/studio/render/templates.ts` as the registry**

This rewrite replaces the whole file, so Task 7's interim `PLATE_REGIONS` set
disappears with it. Keep `plateAllowed` — `validate.ts` imports it — but derive it
from the registry so the two can never drift. Task 10 adds the remaining eight
entries; until then this file will not typecheck, so write Task 10 in the same
sitting or stub the missing entries by pointing them at `drawStatement` and fixing
them in Task 10.

```ts
import type { Platform, TemplateId, ContentItem, ContentPack, Slide } from "../pack";
import type { CutTokens } from "./tokens";
import { drawScoreCard } from "./templates/score-card";
import { drawStatement } from "./templates/statement";
import { drawIgPost } from "./templates/ig-post";
// Task 10 adds: ig-portrait, ig-carousel, ig-story, x-card, x-thread-card,
// reddit-image, li-doc, short-cover.

export interface RenderInput {
  pack: ContentPack;
  item: ContentItem;
  slide: Slide;
  tokens: CutTokens;
  plate: CanvasImageSource | null;
}

export type TemplateDraw = (
  ctx: CanvasRenderingContext2D,
  size: { w: number; h: number },
  input: RenderInput,
) => void;

export interface TemplateSpec {
  id: TemplateId;
  platform: Platform;
  label: string;
  w: number;
  h: number;
  multiSlide: boolean;
  plate: boolean;
  draw: TemplateDraw;
}

export const TEMPLATES: Record<TemplateId, TemplateSpec> = {
  "ig-post": {
    id: "ig-post",
    platform: "instagram",
    label: "Square post",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: true,
    draw: drawIgPost,
  },
  "score-card": {
    id: "score-card",
    platform: "instagram",
    label: "Score card",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: false,
    draw: drawScoreCard,
  },
  statement: {
    id: "statement",
    platform: "instagram",
    label: "Statement",
    w: 1080,
    h: 1080,
    multiSlide: false,
    plate: false,
    draw: drawStatement,
  },
  // …seven more in Task 10
} as Record<TemplateId, TemplateSpec>;

/** Templates whose layout reserves a region a generated plate may occupy. */
export function plateAllowed(template: TemplateId): boolean {
  return TEMPLATES[template]?.plate === true;
}

/** Registry order is the order the studio's picker shows. */
const PLATFORM_ORDER: TemplateId[] = [
  "ig-post",
  "ig-portrait",
  "ig-carousel",
  "ig-story",
  "score-card",
  "statement",
  "x-card",
  "x-thread-card",
  "reddit-image",
  "li-doc",
  "short-cover",
];

export function templatesFor(platform: Platform): TemplateSpec[] {
  return PLATFORM_ORDER.map((id) => TEMPLATES[id]).filter(
    (spec) => spec && spec.platform === platform,
  );
}
```

The `as Record<TemplateId, TemplateSpec>` cast is temporary scaffolding for this
task only. Task 10 removes it, and the registry test's "has an entry for every
declared template id" case is what forces that.

- [ ] **Step 8: Run the registry test**

Run: `npx vitest run src/lib/studio/render/templates.test.ts`
Expected: FAIL on the completeness, size and `templatesFor` cases (three entries
of eleven), PASS on the rest. This is the expected mid-state; Task 10 turns it
green.

- [ ] **Step 9: Commit**

```bash
git add src/lib/studio/render
git commit -m "feat: template registry, frame and the square formats"
```

---

### Task 10: The remaining eight templates

Instagram portrait, carousel and story; X card and thread card; the Reddit image;
the LinkedIn document; the Shorts/TikTok cover. Writing three templates by hand
made the repetition obvious, so this task starts by extracting the type block
into `frame.ts` and then each template is short enough to read in one screen.

**Files:**
- Modify: `src/lib/studio/render/frame.ts` (add `drawHeadlineBlock`, `drawBodyBlock`, `drawIndex`)
- Create: `src/lib/studio/render/templates/ig-portrait.ts`, `ig-carousel.ts`, `ig-story.ts`, `x-card.ts`, `x-thread-card.ts`, `reddit-image.ts`, `li-doc.ts`, `short-cover.ts`
- Modify: `src/lib/studio/render/templates.ts` (all eleven entries, cast removed)
- Modify: `src/lib/studio/render/templates/score-card.ts`, `statement.ts`, `ig-post.ts` (use the extracted helpers)

**Interfaces:**
- Consumes: the Task 9 registry types.
- Produces:
  ```ts
  export function drawHeadlineBlock(
    ctx: CanvasRenderingContext2D,
    input: RenderInput,
    box: Region,
    text: string,
    range?: { max: number; min: number },
  ): number; // returns the y of the last baseline
  export function drawBodyBlock(
    ctx: CanvasRenderingContext2D,
    input: RenderInput,
    box: Region,
    text: string,
  ): number;
  export function drawIndex(
    ctx: CanvasRenderingContext2D,
    size: { w: number; h: number },
    pad: number,
    tokens: CutTokens,
    index: number,
    total: number,
  ): void;
  ```

- [ ] **Step 1: Extract the type helpers into `frame.ts`**

Append to `src/lib/studio/render/frame.ts`:

```ts
import { fitFontSize, type Region } from "./primitives";
import { fontMono, fontSans, headlineTracking } from "./tokens";

/**
 * A headline set as large as fits `box`. Returns the last baseline so the caller
 * can stack a rule or body under it without hard-coding a gap.
 */
export function drawHeadlineBlock(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
  box: Region,
  text: string,
  range: { max: number; min: number } = { max: 76, min: 36 },
): number {
  const fit = fitFontSize(ctx, text, {
    ...range,
    width: box.w,
    height: box.h,
    lineHeight: 1.14,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.save();
  ctx.fillStyle = input.tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  let y = box.y;
  for (const line of fit.lines) {
    y += fit.size * 1.14;
    ctx.fillText(line, box.x, y);
  }
  ctx.restore();
  return y;
}

/** Body copy: 400 weight, tracking 0, subtext colour. Never mono. */
export function drawBodyBlock(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
  box: Region,
  text: string,
): number {
  const fit = fitFontSize(ctx, text, {
    max: 34,
    min: 22,
    width: box.w,
    height: box.h,
    lineHeight: 1.45,
    font: (px) => fontSans(400, px, input.pack.locale),
  });
  ctx.save();
  ctx.fillStyle = input.tokens.subtext;
  ctx.font = fontSans(400, fit.size, input.pack.locale);
  let y = box.y;
  for (const line of fit.lines) {
    y += fit.size * 1.45;
    ctx.fillText(line, box.x, y);
  }
  ctx.restore();
  return y;
}

/** "03 / 07" in the footer rail — mono, because it is a compared value. */
export function drawIndex(
  ctx: CanvasRenderingContext2D,
  size: { w: number; h: number },
  pad: number,
  tokens: CutTokens,
  index: number,
  total: number,
): void {
  const label = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  ctx.save();
  ctx.font = fontMono(500, 22);
  ctx.fillStyle = tokens.subtext;
  ctx.textBaseline = "middle";
  ctx.fillText(label, size.w - pad - ctx.measureText(label).width, size.h - pad - 16);
  ctx.restore();
}
```

Then rewrite the headline/body sections of `score-card.ts`, `statement.ts` and
`ig-post.ts` to call these three instead of inlining `fitFontSize`. The rendered
output must not change — run the browser check in Task 12 before and after if you
want proof.

- [ ] **Step 2: `ig-portrait.ts` — 1080 × 1350, the default feed post**

```ts
import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawIgPortrait: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: pad,
    y: pad + 60,
    w: size.w - pad * 2,
    h: Math.round(size.h * 0.36),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, pad + 26);

  const width = size.w - pad * 2;
  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: plateRegion.y + plateRegion.h + 60, w: width, h: size.h * 0.24 },
    slide.headline,
    { max: 82, min: 40 },
  );

  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 36, 64, 4);
  y += 76;

  if (slide.body) {
    drawRule(ctx, pad, y, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 24, w: width, h: size.h - y - pad - 110 },
      slide.body,
    );
  }
};
```

- [ ] **Step 3: `ig-carousel.ts` — 1080 × 1350, one image per slide**

Slide 0 is the cover (kicker + big headline, no body); the rest are content
slides with a quote or body, an index in the rail, and no plate — a carousel that
alternates plates reads as two different accounts.

```ts
import { drawRule } from "../primitives";
import { fontMono, fontSans } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  drawIndex,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawIgCarousel: TemplateDraw = (ctx, size, input) => {
  const pad = drawFrame(ctx, size, input, null);
  const { tokens, slide, item } = input;
  const width = size.w - pad * 2;
  const isCover = slide.index === 0;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 24);
  ctx.fillText(
    slide.kicker ??
      (isCover
        ? "SWIPE"
        : `${String(slide.index).padStart(2, "0")} — WHAT IT SAYS`),
    pad,
    pad + 26,
  );

  let y = drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: isCover ? size.h * 0.24 : pad + 110,
      w: width,
      h: isCover ? size.h * 0.4 : size.h * 0.3,
    },
    slide.headline,
    isCover ? { max: 108, min: 52 } : { max: 72, min: 36 },
  );

  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 40, 64, 4);
  y += 84;

  if (slide.quote) {
    drawRule(ctx, pad, y, width, tokens);
    y += 28;
    ctx.save();
    ctx.fillStyle = tokens.muted;
    ctx.fillRect(pad, y, width, 8);
    ctx.restore();
    y = drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 20, w: width, h: size.h * 0.22 },
      `“${slide.quote}”`,
    );
  }
  if (slide.body) {
    drawRule(ctx, pad, y + 30, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 54, w: width, h: size.h - y - pad - 160 },
      slide.body,
    );
  }
  if (isCover) {
    ctx.font = fontSans(500, 28, input.pack.locale);
    ctx.fillStyle = tokens.subtext;
    ctx.fillText("Swipe →", pad, size.h - pad - 90);
  }
  drawIndex(ctx, size, pad, tokens, slide.index, item.slides.length);
};
```

- [ ] **Step 4: `ig-story.ts` — 1080 × 1920 with safe areas**

The top 260px and bottom 260px are platform furniture. Nothing but the plate may
enter them.

```ts
import { fontMono } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

const SAFE_TOP = 260;
const SAFE_BOTTOM = 260;

export const drawIgStory: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: 0,
    y: 0,
    w: size.w,
    h: Math.round(size.h * 0.52),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 26);
  ctx.fillText(slide.kicker ?? "FINE PRINT", pad, SAFE_TOP + 30);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: size.h * 0.5, w: width, h: size.h * 0.24 },
    slide.headline,
    { max: 96, min: 46 },
  );
  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 44, 64, 4);

  if (slide.body) {
    drawBodyBlock(
      ctx,
      input,
      {
        x: pad,
        y: y + 90,
        w: width,
        h: size.h - SAFE_BOTTOM - (y + 90) - 40,
      },
      slide.body,
    );
  }
};
```

The footer rail `drawFrame` draws sits at `size.h - pad - 30`, which is inside
the bottom safe area on a 1920-tall canvas. That is deliberate for the story cut:
the rail is decoration a platform overlay may cover. Do not move type there.

- [ ] **Step 5: `x-card.ts` — 1600 × 900, the link-preview cut**

Two columns: type left, plate right. X crops tall images, so nothing important
goes near the vertical edges.

```ts
import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  accentColor,
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawXCard: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const colW = Math.round((size.w - pad * 3) * 0.56);
  const plateRegion = {
    x: pad * 2 + colW,
    y: pad,
    w: size.w - (pad * 3 + colW),
    h: size.h - pad * 2,
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 22);
  ctx.fillText(slide.kicker ?? "ITSFLAG READ IT", pad, pad + 24);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 70, w: colW, h: size.h * 0.38 },
    slide.headline,
    { max: 78, min: 38 },
  );
  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(pad, y + 34, 56, 4);
  y += 72;

  if (slide.body) {
    drawRule(ctx, pad, y, colW, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 22, w: colW, h: size.h - y - pad - 110 },
      slide.body,
    );
  }
};
```

- [ ] **Step 6: `x-thread-card.ts` — 1600 × 900, one per thread reply**

Same canvas, no plate, index in the rail, and the score dial when the slide
carries one — a thread is usually a walk through several scores.

```ts
import { drawDial, drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  drawIndex,
  scoreColor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawXThreadCard: TemplateDraw = (ctx, size, input) => {
  const pad = drawFrame(ctx, size, input, null);
  const { tokens, slide, item } = input;
  const hasScore = slide.score !== undefined;
  const dialR = 120;
  const colW = hasScore
    ? size.w - pad * 3 - dialR * 2
    : size.w - pad * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 22);
  ctx.fillText(slide.kicker ?? "THREAD", pad, pad + 24);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 70, w: colW, h: size.h * 0.34 },
    slide.headline,
    { max: 72, min: 34 },
  );

  if (slide.body) {
    drawRule(ctx, pad, y + 34, colW, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 56, w: colW, h: size.h - y - pad - 150 },
      slide.body,
    );
  }

  if (hasScore) {
    const cx = size.w - pad - dialR;
    const cy = size.h / 2;
    const color = scoreColor(input);
    drawDial(ctx, cx, cy, dialR, slide.score!, color, tokens);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = tokens.fg;
    ctx.font = fontMono(500, dialR * 0.9);
    ctx.fillText(String(slide.score), cx, cy + 2);
    ctx.restore();
  }

  drawIndex(ctx, size, pad, tokens, slide.index, item.slides.length);
};
```

- [ ] **Step 7: `reddit-image.ts` — 1200 × 630**

Reddit's own post body is markdown (`item.body`, exported as text in Task 12);
this is the single image that goes with it. Dense information, small type, plate
across the bottom third.

```ts
import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  padFor,
  scoreColor,
} from "../frame";
import { drawChip } from "../primitives";
import type { TemplateDraw } from "../templates";

export const drawRedditImage: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  const plateRegion = {
    x: pad,
    y: Math.round(size.h * 0.62),
    w: size.w - pad * 2,
    h: Math.round(size.h * 0.24),
  };
  drawFrame(ctx, size, input, plateRegion);
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 20);
  ctx.fillText(slide.kicker ?? "WE READ THE TERMS", pad, pad + 20);

  let y = drawHeadlineBlock(
    ctx,
    input,
    { x: pad, y: pad + 56, w: width, h: size.h * 0.28 },
    slide.headline,
    { max: 62, min: 30 },
  );

  if (slide.score !== undefined) {
    drawChip(
      ctx,
      pad,
      y + 22,
      `SCORE ${slide.score} / 100`,
      scoreColor(input),
      "#FFFFFF",
      20,
    );
    y += 34;
  }
  if (slide.body) {
    drawRule(ctx, pad, y + 40, width, tokens);
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y: y + 56, w: width, h: plateRegion.y - (y + 56) - 20 },
      slide.body,
    );
  }
};
```

- [ ] **Step 8: `li-doc.ts` — 1200 × 1500, a slide of a LinkedIn document**

The paper cut by default; page number bottom-right; a rule under the headline on
every page so the deck reads as a ruled sheet.

```ts
import { drawRule } from "../primitives";
import { fontMono } from "../tokens";
import {
  drawBodyBlock,
  drawFrame,
  drawHeadlineBlock,
  drawIndex,
  padFor,
} from "../frame";
import type { TemplateDraw } from "../templates";

export const drawLiDoc: TemplateDraw = (ctx, size, input) => {
  const pad = drawFrame(ctx, size, input, null);
  const { tokens, slide, item } = input;
  const width = size.w - pad * 2;
  const isCover = slide.index === 0;

  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 22);
  ctx.fillText(
    slide.kicker ?? (isCover ? "ITSFLAG AI" : "WHAT THE DOCUMENT SAYS"),
    pad,
    pad + 24,
  );

  let y = drawHeadlineBlock(
    ctx,
    input,
    {
      x: pad,
      y: isCover ? size.h * 0.28 : pad + 90,
      w: width,
      h: isCover ? size.h * 0.32 : size.h * 0.2,
    },
    slide.headline,
    isCover ? { max: 96, min: 48 } : { max: 64, min: 34 },
  );

  drawRule(ctx, pad, y + 34, width, tokens);
  y += 62;

  const text = slide.quote ? `“${slide.quote}”` : slide.body;
  if (text) {
    drawBodyBlock(
      ctx,
      input,
      { x: pad, y, w: width, h: size.h - y - pad - 130 },
      text,
    );
  }
  drawIndex(ctx, size, pad, tokens, slide.index, item.slides.length);
};
```

- [ ] **Step 9: `short-cover.ts` — 1080 × 1920 cover frame**

A cover, not a story: one line, enormous, centred, over a full-bleed plate. No
body copy — the video says the rest.

```ts
import { fitFontSize } from "../primitives";
import { fontMono, fontSans, headlineTracking } from "../tokens";
import { accentColor, drawFrame, padFor } from "../frame";
import type { TemplateDraw } from "../templates";

export const drawShortCover: TemplateDraw = (ctx, size, input) => {
  const pad = padFor(size.w, size.h);
  drawFrame(ctx, size, input, { x: 0, y: 0, w: size.w, h: size.h });
  const { tokens, slide } = input;
  const width = size.w - pad * 2;

  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = tokens.subtext;
  ctx.font = fontMono(500, 28);
  ctx.fillText(slide.kicker ?? "NOBODY READS THE TERMS", size.w / 2, size.h * 0.3);

  const fit = fitFontSize(ctx, slide.headline, {
    max: 140,
    min: 60,
    width,
    height: size.h * 0.3,
    lineHeight: 1.08,
    font: (px) => fontSans(600, px, input.pack.locale),
  });
  ctx.fillStyle = tokens.fg;
  ctx.font = fontSans(600, fit.size, input.pack.locale);
  ctx.letterSpacing = `${headlineTracking(fit.size)}px`;
  const top = size.h * 0.42;
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, size.w / 2, top + (i + 1) * fit.size * 1.08);
  });
  ctx.letterSpacing = "0px";

  ctx.fillStyle = accentColor(input, tokens);
  ctx.fillRect(size.w / 2 - 32, top + fit.lines.length * fit.size * 1.08 + 50, 64, 4);
  ctx.restore();
};
```

- [ ] **Step 10: Complete the registry**

Add the eight remaining entries to `TEMPLATES` and delete the
`as Record<TemplateId, TemplateSpec>` cast so TypeScript checks completeness:

| id | platform | w × h | multiSlide | plate | label |
| --- | --- | --- | --- | --- | --- |
| `ig-portrait` | instagram | 1080 × 1350 | no | yes | Portrait post |
| `ig-carousel` | instagram | 1080 × 1350 | **yes** | no | Carousel |
| `ig-story` | instagram | 1080 × 1920 | no | yes | Story |
| `x-card` | x | 1600 × 900 | no | yes | X card |
| `x-thread-card` | x | 1600 × 900 | **yes** | no | X thread |
| `reddit-image` | reddit | 1200 × 630 | no | yes | Reddit image |
| `li-doc` | linkedin | 1200 × 1500 | **yes** | no | LinkedIn document |
| `short-cover` | shorts | 1080 × 1920 | no | yes | Shorts cover |

- [ ] **Step 11: Run the registry test**

Run: `npx vitest run src/lib/studio/render/templates.test.ts`
Expected: PASS, 7 tests — including the completeness case that failed at the end
of Task 9.

- [ ] **Step 12: Typecheck and run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 13: Commit**

```bash
git add src/lib/studio/render
git commit -m "feat: the remaining eight social templates"
```

---

### Task 11: Grounded copy generation

The same provider, the same request function, the same fallback-model chain the
website's scanner uses — moved in Task 1 precisely so this is a reuse and not a
second implementation. The model writes words and picks fact ids; it never
invents figures, and the validator refuses the draft if it tries.

**Files:**
- Create: `src/lib/studio/prompts/copy.ts`
- Create: `src/lib/studio/copy.ts`
- Create: `src/lib/studio/copy.test.ts`

**Interfaces:**
- Consumes: `resolveAiConfig` from `@/lib/analysis/ai`, `requestChatJson` and `AiConfig` from `@/lib/ai/request`, `validateGrounding` from `./validate`, `factsFromScans`-built facts, `TEMPLATES` from `./render/templates`.
- Produces:
  ```ts
  export interface DraftRequest {
    brief: string;
    locale: Locale;
    facts: Fact[];
    targets: Array<{ platform: Platform; template: TemplateId; cut: Cut; slideCount: number }>;
  }
  export async function draftItems(req: DraftRequest): Promise<ContentItem[]>;
  export function parseDraft(content: string | undefined, req: DraftRequest): ContentItem[];
  ```
  `parseDraft` is exported for the test: it is the whole risky part, and it needs no network.

- [ ] **Step 1: Write the prompt module, `src/lib/studio/prompts/copy.ts`**

```ts
import type { DraftRequest } from "../copy";

/**
 * The copy system prompt. The voice rules are quoted from
 * brand/BRAND-GUIDELINES.md §7; the fact rule is repeated three times on purpose
 * because it is the one the validator will reject on.
 */
export function buildCopySystem(req: DraftRequest): string {
  return [
    "You write social copy for ItsFlag AI, a tool that reads a website's Terms of",
    "Service or Privacy Policy and returns a plain-language summary, a 0-100",
    "toxicity score, and per-clause findings.",
    "",
    "VOICE",
    "- Short sentences. Concrete nouns. The finding, then the consequence.",
    "- Calm, factual, specific. Prosecutorial, never hysterical.",
    "- Say: \"They can change the terms at any time, without telling you.\"",
    "- Never say: \"SHOCKING things hidden in their terms\", \"leverage AI-powered",
    "  insights\", or anything with a siren emoji.",
    "- Never state that a clause is illegal or unenforceable. Never call a company",
    "  a wrongdoer. Quote its document instead.",
    "- Never promise legal advice.",
    "",
    "FACTS — THE HARD RULE",
    "You are given a closed list of facts. Every number you write must be the",
    "`value` of one of those facts, and you must list the `id` of each fact a",
    "slide uses in that slide's `factIds`. You may not compute new numbers, round",
    "them, turn them into percentages, or write \"9 out of 10\" style figures.",
    "If a number is not in the list, write the sentence without a number.",
    "Years (2026), the fixed band edges (0, 33, 34, 66, 67, 100) and slide",
    "ordinals are the only exceptions.",
    "",
    `LANGUAGE: write in ${req.locale === "ar" ? "Arabic" : "English"}.`,
    req.locale === "ar"
      ? "Arabic copy is written, not translated. Keep the wordmark \"ItsFlag\" in Latin and all digits Western."
      : "",
    "",
    "OUTPUT: JSON only, no prose around it, matching:",
    '{"items":[{"caption":"…","hashtags":["#one"],"altText":"…","body":"…optional markdown, reddit only…",',
    '"slides":[{"index":0,"kicker":"OPTIONAL MONO LABEL","headline":"…","body":"…","quote":"…","score":82,"factIds":["scans.worst"]}]}]}',
    "One entry in `items` per requested target, in the same order.",
    "`kicker` is upper case and at most 28 characters. `headline` is at most 70",
    "characters. `altText` describes the rendered image for a screen reader and is",
    "required. At most 8 hashtags, each a single word starting with #.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCopyUser(req: DraftRequest): string {
  const facts = req.facts
    .map(
      (f) =>
        `- ${f.id}: ${f.value} — ${f.label}${f.subject ? ` (${f.subject})` : ""}`,
    )
    .join("\n");
  const targets = req.targets
    .map(
      (t, i) =>
        `${i + 1}. platform=${t.platform} template=${t.template} cut=${t.cut} slides=${t.slideCount}`,
    )
    .join("\n");
  return [
    `BRIEF: ${req.brief}`,
    "",
    "FACTS AVAILABLE:",
    facts || "- (none)",
    "",
    "TARGETS:",
    targets,
    "",
    "Write one item per target. Produce exactly the requested number of slides",
    "for each. A single-slide target gets one slide with index 0.",
  ].join("\n");
}
```

- [ ] **Step 2: Write the failing test**

Create `src/lib/studio/copy.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parseDraft, type DraftRequest } from "./copy";
import type { Fact } from "./pack";

const facts: Fact[] = [
  {
    id: "scans.total",
    label: "documents scanned",
    value: 412,
    subject: null,
    source: "scans row count",
  },
];

const req: DraftRequest = {
  brief: "the corpus so far",
  locale: "en",
  facts,
  targets: [
    {
      platform: "instagram",
      template: "ig-carousel",
      cut: "dark",
      slideCount: 2,
    },
  ],
};

function reply(items: unknown): string {
  return JSON.stringify({ items });
}

const goodItem = {
  caption: "412 documents read so far.",
  hashtags: ["#privacy"],
  altText: "Carousel cover reading 412 documents read so far",
  slides: [
    { index: 0, headline: "412 documents read", factIds: ["scans.total"] },
    { index: 1, headline: "Here is what we found", factIds: [] },
  ],
};

describe("parseDraft", () => {
  it("returns one item per target, stamped with the requested target", () => {
    const items = parseDraft(reply([goodItem]), req);
    expect(items).toHaveLength(1);
    expect(items[0].platform).toBe("instagram");
    expect(items[0].template).toBe("ig-carousel");
    expect(items[0].cut).toBe("dark");
    expect(items[0].plate).toBeNull();
  });

  it("tolerates a fenced code block around the JSON", () => {
    const fenced = "```json\n" + reply([goodItem]) + "\n```";
    expect(parseDraft(fenced, req)).toHaveLength(1);
  });

  it("throws on a missing reply", () => {
    expect(() => parseDraft(undefined, req)).toThrow(/copy_empty/);
  });

  it("throws when the item count does not match the targets", () => {
    expect(() => parseDraft(reply([goodItem, goodItem]), req)).toThrow(
      /copy_item_count/,
    );
  });

  it("throws when a target's slide count is not met", () => {
    const short = { ...goodItem, slides: [goodItem.slides[0]] };
    expect(() => parseDraft(reply([short]), req)).toThrow(/copy_slide_count/);
  });

  it("throws when the copy contains an ungrounded number", () => {
    const bad = {
      ...goodItem,
      caption: "9 out of 10 policies hide this.",
    };
    expect(() => parseDraft(reply([bad]), req)).toThrow(/copy_ungrounded/);
  });

  it("throws when the schema is violated", () => {
    const bad = { ...goodItem, altText: "" };
    expect(() => parseDraft(reply([bad]), req)).toThrow();
  });

  it("renumbers slide indexes so they are contiguous from zero", () => {
    const odd = {
      ...goodItem,
      slides: [
        { index: 7, headline: "a", factIds: [] },
        { index: 9, headline: "b", factIds: [] },
      ],
    };
    expect(
      parseDraft(reply([odd]), req)[0].slides.map((s) => s.index),
    ).toEqual([0, 1]);
  });

  it("drops a hashtag that is not a single word rather than failing the draft", () => {
    const bad = { ...goodItem, hashtags: ["#privacy", "#two words", "terms"] };
    expect(parseDraft(reply([bad]), req)[0].hashtags).toEqual(["#privacy"]);
  });
});
```

Note the two malformed-input policies in this test, which differ on purpose: a
bad hashtag is dropped, a bad slide count throws. A hashtag is decoration; a
missing slide means the carousel would render short.

- [ ] **Step 3: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/copy.test.ts`
Expected: FAIL — cannot resolve `./copy`.

- [ ] **Step 4: Implement `src/lib/studio/copy.ts`**

```ts
import { resolveAiConfig } from "@/lib/analysis/ai";
import { requestChatJson } from "@/lib/ai/request";
import type { Locale } from "@/lib/types";
import {
  contentItemSchema,
  type ContentItem,
  type Fact,
  type Platform,
  type TemplateId,
} from "./pack";
import { validateGrounding } from "./validate";
import { buildCopySystem, buildCopyUser } from "./prompts/copy";
import type { Cut } from "./render/tokens";

const COPY_TIMEOUT_MS = 90_000;

export interface DraftTarget {
  platform: Platform;
  template: TemplateId;
  cut: Cut;
  slideCount: number;
}

export interface DraftRequest {
  brief: string;
  locale: Locale;
  facts: Fact[];
  targets: DraftTarget[];
}

/**
 * Draft copy for every target in one request, then hand the reply to
 * `parseDraft`. Because the validator runs inside the request's `validate`
 * callback, an ungrounded draft counts as a failed request and the configured
 * fallback model gets one shot at it — which is the one auto-retry the spec
 * allows. A second failure surfaces to the caller.
 */
export async function draftItems(req: DraftRequest): Promise<ContentItem[]> {
  const config = await resolveAiConfig();
  if (!config) throw new Error("copy_no_provider");
  return requestChatJson(
    config,
    {
      messages: [
        { role: "system", content: buildCopySystem(req) },
        { role: "user", content: buildCopyUser(req) },
      ],
      temperature: 0.4,
      response_format: { type: "json_object" },
    },
    COPY_TIMEOUT_MS,
    "copy_http",
    (content) => parseDraft(content, req),
  );
}

/** Reply → validated items. Pure, so the whole risky path is unit-testable. */
export function parseDraft(
  content: string | undefined,
  req: DraftRequest,
): ContentItem[] {
  if (!content?.trim()) throw new Error("copy_empty");
  const parsed = JSON.parse(stripFence(content));
  const raw = Array.isArray(parsed?.items) ? parsed.items : null;
  if (!raw) throw new Error("copy_no_items");
  if (raw.length !== req.targets.length) {
    throw new Error(
      `copy_item_count: got ${raw.length}, expected ${req.targets.length}`,
    );
  }

  return raw.map((entry: any, i: number) => {
    const target = req.targets[i];
    const slides = Array.isArray(entry?.slides) ? entry.slides : [];
    if (slides.length !== target.slideCount) {
      throw new Error(
        `copy_slide_count: target ${i + 1} got ${slides.length}, expected ${target.slideCount}`,
      );
    }

    const item = contentItemSchema.parse({
      platform: target.platform,
      template: target.template,
      cut: target.cut,
      caption: String(entry?.caption ?? "").trim(),
      // A malformed tag is the model's slip, not a reason to lose the draft.
      hashtags: (Array.isArray(entry?.hashtags) ? entry.hashtags : []).filter(
        (t: unknown) => typeof t === "string" && /^#[\p{L}\p{N}_]+$/u.test(t),
      ),
      altText: String(entry?.altText ?? "").trim(),
      body: typeof entry?.body === "string" ? entry.body : undefined,
      plate: null,
      slides: slides.map((s: any, index: number) => ({
        index, // renumbered: the model's own indexes are advisory
        kicker: typeof s?.kicker === "string" ? s.kicker : undefined,
        headline: String(s?.headline ?? "").trim(),
        body: typeof s?.body === "string" ? s.body : undefined,
        quote: typeof s?.quote === "string" ? s.quote : undefined,
        score: typeof s?.score === "number" ? Math.round(s.score) : undefined,
        accent: typeof s?.accent === "string" ? s.accent : undefined,
        factIds: Array.isArray(s?.factIds)
          ? s.factIds.filter((f: unknown) => typeof f === "string")
          : [],
      })),
    });

    const prose = [item.caption, item.body ?? "", ...item.slides.flatMap((s) => [
      s.headline,
      s.body ?? "",
      s.quote ?? "",
    ])].join("\n");
    const ungrounded = validateGrounding(prose, req.facts);
    if (ungrounded.length > 0) {
      throw new Error(`copy_ungrounded: ${ungrounded[0].message}`);
    }
    return item;
  });
}

/** Some models fence JSON even when asked not to. */
function stripFence(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  return (fenced ? fenced[1] : text).trim();
}
```

An `accent` the model invents that is not one of the four allowed values fails
`contentItemSchema.parse`, which is correct: a fifth chroma should stop the draft,
not be silently dropped the way a malformed hashtag is.

- [ ] **Step 5: Run the test**

Run: `npx vitest run src/lib/studio/copy.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 6: Typecheck and run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/copy.ts src/lib/studio/copy.test.ts src/lib/studio/prompts/copy.ts
git commit -m "feat: grounded copy generation through the shared provider"
```

---

### Task 12: Plate generation — the ten image directions

The image provider configured in Task 2, driven by a fixed library of art
directions. The model never sees a request for text, a logo, or a colour; the
renderer's `drawPlate` is what makes the result brand-safe, and the prompt's job
is only to keep the subject inside the world.

**Files:**
- Create: `src/lib/studio/prompts/image.ts`
- Create: `src/lib/studio/prompts/image.test.ts`
- Create: `src/lib/studio/plate.ts`

**Interfaces:**
- Consumes: `resolveImageConfig`, `generateImage` from `@/lib/ai/image`; `getStudioStore` from `./store`; `TEMPLATES` from `./render/templates`.
- Produces:
  ```ts
  export const IMAGE_DIRECTIONS: readonly ImageDirection[];
  export interface ImageDirection { id: string; label: string; subject: string }
  export function buildImagePrompt(directionId: string, subject?: string): string;
  export function sizeForTemplate(template: TemplateId): "1024x1024" | "1024x1792" | "1792x1024";
  export async function generatePlate(opts: { slug: string; index: number; template: TemplateId; direction: string; subject?: string; accent?: Plate["accent"] }): Promise<Plate>;
  ```

- [ ] **Step 1: Write the failing prompt test**

Create `src/lib/studio/prompts/image.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  IMAGE_DIRECTIONS,
  buildImagePrompt,
  sizeForTemplate,
} from "./image";

describe("IMAGE_DIRECTIONS", () => {
  it("ships the ten directions from the spec, with unique ids", () => {
    expect(IMAGE_DIRECTIONS.map((d) => d.id)).toEqual([
      "document-macro",
      "fine-print-wall",
      "paper-texture",
      "screen-glow",
      "terms-scroll",
      "architecture-dusk",
      "signature-line",
      "checkbox-macro",
      "halftone-sky",
      "redaction",
    ]);
    expect(new Set(IMAGE_DIRECTIONS.map((d) => d.id)).size).toBe(10);
  });
});

describe("buildImagePrompt", () => {
  it("includes the direction's subject", () => {
    expect(buildImagePrompt("checkbox-macro")).toContain("checkbox");
  });

  it("always forbids text, logos and people", () => {
    for (const d of IMAGE_DIRECTIONS) {
      const p = buildImagePrompt(d.id).toLowerCase();
      expect(p).toContain("no text");
      expect(p).toContain("no logo");
      expect(p).toContain("no people");
    }
  });

  it("asks for a desaturated near-monochrome image", () => {
    // The renderer duotones it anyway; a saturated source fights the scrim.
    expect(buildImagePrompt("halftone-sky")).toMatch(/monochrome|desaturated/i);
  });

  it("appends a caller subject without dropping the direction", () => {
    const p = buildImagePrompt("paper-texture", "a torn contract edge");
    expect(p).toContain("a torn contract edge");
    expect(p).toContain("no text");
  });

  it("throws on an unknown direction", () => {
    expect(() => buildImagePrompt("nope")).toThrow(/unknown direction/i);
  });
});

describe("sizeForTemplate", () => {
  it("picks portrait, landscape or square from the template's aspect", () => {
    expect(sizeForTemplate("ig-story")).toBe("1024x1792");
    expect(sizeForTemplate("x-card")).toBe("1792x1024");
    expect(sizeForTemplate("ig-post")).toBe("1024x1024");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/prompts/image.test.ts`
Expected: FAIL — cannot resolve `./image`.

- [ ] **Step 3: Implement `src/lib/studio/prompts/image.ts`**

```ts
import { TEMPLATES } from "../render/templates";
import type { TemplateId } from "../pack";

export interface ImageDirection {
  id: string;
  label: string;
  /** The subject clause, dropped into the shared preamble. */
  subject: string;
}

/**
 * Ten directions, and only ten. A plate is atmosphere behind type, so every
 * subject is a surface, a texture or a room — never an illustration of an idea,
 * never an icon, never a metaphor a viewer has to decode.
 */
export const IMAGE_DIRECTIONS: readonly ImageDirection[] = [
  {
    id: "document-macro",
    label: "Document macro",
    subject:
      "an extreme close-up of a printed legal document at a shallow angle, paper fibres visible, lines of type reduced to grey rhythm",
  },
  {
    id: "fine-print-wall",
    label: "Fine-print wall",
    subject:
      "a wall of dense printed columns receding out of focus, the texture of small type rather than readable words",
  },
  {
    id: "paper-texture",
    label: "Paper texture",
    subject:
      "a sheet of heavy uncoated paper lit from one side, a single soft fold shadow crossing it",
  },
  {
    id: "screen-glow",
    label: "Screen glow",
    subject:
      "the glow of an unlit room lit only by an off-frame screen, dust in the air, a hard edge of light on a desk",
  },
  {
    id: "terms-scroll",
    label: "Terms scroll",
    subject:
      "a long continuous roll of printed paper falling away from the camera, curling at the far end",
  },
  {
    id: "architecture-dusk",
    label: "Architecture at dusk",
    subject:
      "a flat modernist façade at dusk, one grid of windows, no signage, sky just past sunset",
  },
  {
    id: "signature-line",
    label: "Signature line",
    subject:
      "an empty signature line on a contract, macro, the ruled line running out of focus, a pen resting out of frame",
  },
  {
    id: "checkbox-macro",
    label: "Checkbox macro",
    subject:
      "a macro of a single printed checkbox on a form, unchecked, paper grain filling the frame",
  },
  {
    id: "halftone-sky",
    label: "Halftone sky",
    subject:
      "an overcast sky rendered as coarse newspaper halftone dots, nothing else in frame",
  },
  {
    id: "redaction",
    label: "Redaction",
    subject:
      "a printed page with several lines struck out by solid black bars, macro, the remaining type out of focus",
  },
];

/**
 * The shared preamble and the negative clause. `drawPlate` desaturates, duotones
 * and scrims whatever comes back, so a saturated or text-bearing source is not a
 * stylistic disagreement — it is an unusable plate.
 */
const PREAMBLE = [
  "Editorial photograph for a legal-transparency product.",
  "Near-monochrome and desaturated, one soft light source, calm and precise,",
  "generous empty space, shallow depth of field, fine film grain.",
  "Composition: the subject occupies the outer third; the centre stays quiet and",
  "even in tone so type can sit over it.",
].join(" ");

const NEGATIVE = [
  "Absolutely no text, no words, no letters, no numbers, no captions,",
  "no logo, no watermark, no signage, no UI, no charts.",
  "No people, no faces, no hands.",
  "No gavels, scales, columns or wax seals. No sirens, skulls or hazard tape.",
  "No sparkles, orbs, neural meshes or startup gradients.",
  "No saturated colour, no neon, no rainbow.",
].join(" ");

export function buildImagePrompt(directionId: string, subject?: string): string {
  const direction = IMAGE_DIRECTIONS.find((d) => d.id === directionId);
  if (!direction) throw new Error(`unknown direction: ${directionId}`);
  return [
    PREAMBLE,
    `Subject: ${direction.subject}${subject ? `. ${subject}` : ""}.`,
    NEGATIVE,
  ].join("\n");
}

/** Match the plate's aspect to the template so drawPlate never has to crop hard. */
export function sizeForTemplate(
  template: TemplateId,
): "1024x1024" | "1024x1792" | "1792x1024" {
  const spec = TEMPLATES[template];
  if (!spec) return "1024x1024";
  const ratio = spec.w / spec.h;
  if (ratio > 1.2) return "1792x1024";
  if (ratio < 0.85) return "1024x1792";
  return "1024x1024";
}
```

- [ ] **Step 4: Run the prompt test**

Run: `npx vitest run src/lib/studio/prompts/image.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Implement `src/lib/studio/plate.ts`**

```ts
import { generateImage, resolveImageConfig } from "@/lib/ai/image";
import type { Plate, TemplateId } from "./pack";
import { getStudioStore } from "./store";
import { buildImagePrompt, sizeForTemplate } from "./prompts/image";
import { plateAllowed } from "./render/templates";

/**
 * Generate one plate and store it beside its pack.
 *
 * The provider comes from admin settings only — there is no env fallback for the
 * image model, so an unconfigured studio fails with a message that points at the
 * admin card rather than silently producing nothing.
 */
export async function generatePlate(opts: {
  slug: string;
  index: number;
  template: TemplateId;
  direction: string;
  subject?: string;
  accent?: Plate["accent"];
}): Promise<Plate> {
  if (!plateAllowed(opts.template)) {
    throw new Error(`plate_not_allowed: ${opts.template}`);
  }
  const config = await resolveImageConfig();
  if (!config) throw new Error("plate_no_provider");

  const prompt = buildImagePrompt(opts.direction, opts.subject);
  const bytes = await generateImage(
    config,
    prompt,
    sizeForTemplate(opts.template),
  );
  const assetName = `plate-${opts.index}.png`;
  await getStudioStore().putAsset(opts.slug, assetName, bytes);

  return {
    assetName,
    prompt,
    direction: opts.direction,
    accent: opts.accent ?? "brand",
  };
}
```

- [ ] **Step 6: Typecheck and run the suite**

Run: `npx tsc --noEmit && npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/plate.ts src/lib/studio/prompts/image.ts src/lib/studio/prompts/image.test.ts
git commit -m "feat: plate generation with a fixed direction library"
```

---

### Task 13: Server actions for the studio

Everything the UI and the CLI both need, in one place, each one superadmin-gated.
Written before the UI so the client component has a real API to call.

**Files:**
- Create: `src/lib/studio/assemble.ts`
- Create: `src/lib/studio/assemble.test.ts`
- Create: `src/lib/studio/actions.ts`

**Interfaces:**
- Consumes: `requireSuperadmin` from `@/lib/auth/session`; `buildFactPack` from `./facts`; `draftItems` from `./copy`; `generatePlate` from `./plate`; `lintPack` from `./validate`; `getStudioStore` from `./store`; `slugify`, `parsePack` from `./pack`.
- Produces:
  ```ts
  export interface DraftResult { pack: ContentPack; violations: Violation[] }
  export async function draftPack(input: {
    brief: string;
    locale: Locale;
    targets: DraftTarget[];
    scanId?: string;
  }): Promise<DraftResult>;
  export async function savePackAction(pack: unknown): Promise<{ ok: true; slug: string } | { ok: false; violations: Violation[] }>;
  export async function addPlateAction(input: { slug: string; itemIndex: number; direction: string; subject?: string; accent?: Plate["accent"] }): Promise<ContentPack>;
  export async function regenerateItemAction(input: { slug: string; itemIndex: number; brief?: string }): Promise<ContentPack>;
  export async function deletePackAction(slug: string): Promise<void>;
  export async function listPacksAction(): Promise<PackSummary[]>;
  ```
  and, in `assemble.ts` (a plain module — a `"use server"` file may only export
  async functions, so the pure helper cannot live in `actions.ts`):
  ```ts
  export function assemblePack(input: { brief: string; locale: Locale; facts: Fact[]; factPackId: string; items: ContentItem[]; now: Date }): ContentPack;
  ```

- [ ] **Step 1: Write the failing test**

Only the pure composition is worth a unit test here; the network paths are covered
by Tasks 11 and 12, and the gate by the route check in Task 14. Create
`src/lib/studio/assemble.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { assemblePack } from "./assemble";
import type { ContentItem, Fact } from "./pack";

const facts: Fact[] = [
  {
    id: "scans.total",
    label: "documents scanned",
    value: 412,
    subject: null,
    source: "scans row count",
  },
];

const items: ContentItem[] = [
  {
    platform: "x",
    template: "x-card",
    cut: "dark",
    caption: "412 documents read.",
    hashtags: ["#privacy"],
    altText: "A card reading 412 documents read",
    slides: [{ index: 0, headline: "412 read", factIds: ["scans.total"] }],
    plate: null,
  },
];

describe("assemblePack", () => {
  it("dates the slug from the given clock and keeps the brief", () => {
    const pack = assemblePack({
      brief: "Corpus update",
      locale: "en",
      facts,
      factPackId: "fp_1",
      items,
      now: new Date("2026-08-31T09:00:00.000Z"),
    });
    expect(pack.slug).toBe("2026-08-31-corpus-update");
    expect(pack.brief).toBe("Corpus update");
    expect(pack.createdAt).toBe("2026-08-31T09:00:00.000Z");
    expect(pack.factPackId).toBe("fp_1");
  });

  it("inlines the facts so the pack renders the same a month later", () => {
    const pack = assemblePack({
      brief: "b",
      locale: "en",
      facts,
      factPackId: "fp_1",
      items,
      now: new Date("2026-08-31T09:00:00.000Z"),
    });
    expect(pack.facts).toEqual(facts);
  });

  it("refuses to assemble a pack with no items", () => {
    expect(() =>
      assemblePack({
        brief: "b",
        locale: "en",
        facts,
        factPackId: "fp_1",
        items: [],
        now: new Date("2026-08-31T09:00:00.000Z"),
      }),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/assemble.test.ts`
Expected: FAIL — cannot resolve `./assemble`.

- [ ] **Step 3: Implement `src/lib/studio/assemble.ts`**

A `"use server"` module may only export async functions, so the pure helper gets
its own plain module. Both the actions and the CLI import it from here.

```ts
import type { Locale } from "@/lib/types";
import {
  parsePack,
  slugify,
  type ContentItem,
  type ContentPack,
  type Fact,
} from "./pack";

/** Pure assembly, so the shape of a pack is testable without a provider. */
export function assemblePack(input: {
  brief: string;
  locale: Locale;
  facts: Fact[];
  factPackId: string;
  items: ContentItem[];
  now: Date;
}): ContentPack {
  return parsePack({
    slug: slugify(input.brief, input.now),
    createdAt: input.now.toISOString(),
    brief: input.brief,
    locale: input.locale,
    factPackId: input.factPackId,
    facts: input.facts,
    items: input.items,
  });
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/assemble.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Implement `src/lib/studio/actions.ts`**

```ts
"use server";

import { requireSuperadmin } from "@/lib/auth/session";
import type { Locale } from "@/lib/types";
import { buildFactPack } from "./facts";
import { draftItems, type DraftTarget } from "./copy";
import { generatePlate } from "./plate";
import { lintPack, type Violation } from "./validate";
import { getStudioStore } from "./store";
import { assemblePack } from "./assemble";
import { parsePack, type ContentPack, type Plate } from "./pack";

/**
 * `DraftResult` is a type-only export, which a `"use server"` module allows —
 * only *values* have to be async functions there.
 */
export interface DraftResult {
  pack: ContentPack;
  /** Non-blocking on draft; blocking on save. */
  violations: Violation[];
}

/**
 * Build the fact pack, draft copy for every target, assemble and lint. Does not
 * save: the studio shows the draft with its violations first, and the save is
 * the gate.
 */
export async function draftPack(input: {
  brief: string;
  locale: Locale;
  targets: DraftTarget[];
  scanId?: string;
}): Promise<DraftResult> {
  await requireSuperadmin();
  if (input.targets.length === 0) throw new Error("draft_no_targets");
  const factPack = await buildFactPack({ scanId: input.scanId });
  const items = await draftItems({
    brief: input.brief,
    locale: input.locale,
    facts: factPack.facts,
    targets: input.targets,
  });
  const pack = assemblePack({
    brief: input.brief,
    locale: input.locale,
    facts: factPack.facts,
    factPackId: factPack.id,
    items,
    now: new Date(),
  });
  return { pack, violations: lintPack(pack) };
}

/** The blocking gate: a pack with violations is never written. */
export async function savePackAction(
  input: unknown,
): Promise<{ ok: true; slug: string } | { ok: false; violations: Violation[] }> {
  await requireSuperadmin();
  const pack = parsePack(input);
  const violations = lintPack(pack);
  if (violations.length > 0) return { ok: false, violations };
  await getStudioStore().savePack(pack);
  return { ok: true, slug: pack.slug };
}

/** Generate a plate for one item and persist the updated pack. */
export async function addPlateAction(input: {
  slug: string;
  itemIndex: number;
  direction: string;
  subject?: string;
  accent?: Plate["accent"];
}): Promise<ContentPack> {
  await requireSuperadmin();
  const store = getStudioStore();
  const pack = await store.getPack(input.slug);
  if (!pack) throw new Error("plate_no_pack");
  const item = pack.items[input.itemIndex];
  if (!item) throw new Error("plate_no_item");

  item.plate = await generatePlate({
    slug: pack.slug,
    index: input.itemIndex,
    template: item.template,
    direction: input.direction,
    subject: input.subject,
    accent: input.accent,
  });
  const next = parsePack(pack);
  await store.savePack(next);
  return next;
}

/** Redraft one item in place, keeping every other item untouched. */
export async function regenerateItemAction(input: {
  slug: string;
  itemIndex: number;
  brief?: string;
}): Promise<ContentPack> {
  await requireSuperadmin();
  const store = getStudioStore();
  const pack = await store.getPack(input.slug);
  if (!pack) throw new Error("regen_no_pack");
  const item = pack.items[input.itemIndex];
  if (!item) throw new Error("regen_no_item");

  const [fresh] = await draftItems({
    brief: input.brief?.trim() || pack.brief,
    locale: pack.locale,
    // The stored facts, not new ones: a redraft must stay consistent with its
    // siblings, and the pack's numbers are already inlined.
    facts: pack.facts,
    targets: [
      {
        platform: item.platform,
        template: item.template,
        cut: item.cut,
        slideCount: item.slides.length,
      },
    ],
  });
  pack.items[input.itemIndex] = { ...fresh, plate: item.plate };
  const next = parsePack(pack);
  await store.savePack(next);
  return next;
}

export async function deletePackAction(slug: string): Promise<void> {
  await requireSuperadmin();
  await getStudioStore().deletePack(slug);
}

export async function listPacksAction() {
  await requireSuperadmin();
  return getStudioStore().listPacks();
}
```

Note `regenerateItemAction` keeps the existing plate: a plate costs an image
call, and rewording a headline is not a reason to spend one.

- [ ] **Step 6: Typecheck and build**

Run: `npx tsc --noEmit && npm run build`
Expected: both clean. A "server actions must be async" error here means a value
export slipped into `actions.ts` — it belongs in `assemble.ts`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/studio/actions.ts src/lib/studio/assemble.ts src/lib/studio/assemble.test.ts
git commit -m "feat: studio server actions"
```

---

### Task 14: The /studio page

Three columns: the brief and pickers on the left, the canvas preview and its
filmstrip in the middle, the copy editor on the right. The canvas is the same
code path the export uses, so what is on screen is what downloads.

**Files:**
- Create: `src/app/(app)/studio/page.tsx`
- Create: `src/app/(app)/studio/studio-client.tsx`
- Create: `src/app/(app)/studio/canvas-preview.tsx`
- Create: `src/app/(app)/studio/target-picker.tsx`
- Create: `src/app/(app)/studio/copy-editor.tsx`
- Create: `src/lib/studio/render/draw.ts`

**Interfaces:**
- Consumes: `TEMPLATES`, `templatesFor`, `RenderInput` from `@/lib/studio/render/templates`; `CUTS` from `@/lib/studio/render/tokens`; `resolveImageConfig` from `@/lib/ai/image` (server component only — the page passes a boolean, never the config); the Task 13 actions; existing `Button`, `Input`, `Label`, `Textarea`, `Card`, `Badge` from `@/components/ui/*`; `BackButton`, `OneShotToast` as the admin page uses them.
- Produces: `export async function drawItem(canvas: HTMLCanvasElement, pack: ContentPack, itemIndex: number, slideIndex: number): Promise<void>` in `render/draw.ts` — the single entry point shared by the preview and the export.

- [ ] **Step 1: Write `src/lib/studio/render/draw.ts`**

```ts
import type { ContentPack } from "../pack";
import { CUTS } from "./tokens";
import { TEMPLATES } from "./templates";

/** Plate bitmaps are fetched once per URL per page load. */
const plateCache = new Map<string, Promise<HTMLImageElement>>();

function loadPlate(url: string): Promise<HTMLImageElement> {
  let pending = plateCache.get(url);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`plate_load_failed: ${url}`));
      img.src = url;
    });
    plateCache.set(url, pending);
  }
  return pending;
}

/**
 * Draw one slide of one item at full pixel size. The preview scales the canvas
 * down with CSS, so preview and export are the same pixels — the export is just
 * `canvas.toBlob` on the result.
 */
export async function drawItem(
  canvas: HTMLCanvasElement,
  pack: ContentPack,
  itemIndex: number,
  slideIndex: number,
): Promise<void> {
  const item = pack.items[itemIndex];
  if (!item) throw new Error(`no item ${itemIndex}`);
  const slide = item.slides[Math.min(slideIndex, item.slides.length - 1)];
  const spec = TEMPLATES[item.template];

  canvas.width = spec.w;
  canvas.height = spec.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_2d_context");

  let plate: HTMLImageElement | null = null;
  if (item.plate && spec.plate) {
    try {
      plate = await loadPlate(
        `/studio/asset/${pack.slug}/${item.plate.assetName}`,
      );
    } catch {
      // A missing plate must not blank the card — draw the type-only layout.
      plate = null;
    }
  }

  ctx.clearRect(0, 0, spec.w, spec.h);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.direction = pack.locale === "ar" ? "rtl" : "ltr";
  spec.draw(ctx, { w: spec.w, h: spec.h }, {
    pack,
    item,
    slide,
    tokens: CUTS[item.cut],
    plate,
  });
}
```

- [ ] **Step 2: Write the page shell, `src/app/(app)/studio/page.tsx`**

Same gate shape as `admin/page.tsx` — server-side role check, not a hidden nav
link.

```tsx
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getStudioStore } from "@/lib/studio/store";
import { resolveImageConfig } from "@/lib/ai/image";
import { buildFactPack } from "@/lib/studio/facts";
import { IMAGE_DIRECTIONS } from "@/lib/studio/prompts/image";
import { BackButton } from "@/components/layout/back-button";
import { StudioClient } from "./studio-client";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "superadmin") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--risk-high)/0.12)]">
          <ShieldAlert className="h-7 w-7 text-[hsl(var(--risk-high))]" />
        </div>
        <p className="text-muted-foreground">
          The content studio is superadmin only.
        </p>
        <BackButton href="/" />
      </div>
    );
  }

  const [packs, factPack, scans, imageConfig] = await Promise.all([
    getStudioStore().listPacks(),
    buildFactPack(),
    getDb().listAllScans(),
    resolveImageConfig(),
  ]);

  return (
    <StudioClient
      packs={packs}
      facts={factPack.facts}
      imageReady={imageConfig !== null}
      directions={IMAGE_DIRECTIONS.map((d) => ({ id: d.id, label: d.label }))}
      scans={scans.slice(0, 50).map((s) => ({
        id: s.id,
        label: `${s.base_url} — ${s.toxicity_score}`,
      }))}
    />
  );
}
```

- [ ] **Step 3: Write `src/app/(app)/studio/target-picker.tsx`**

```tsx
"use client";

import { TEMPLATES, templatesFor } from "@/lib/studio/render/templates";
import { PLATFORMS, type Platform, type TemplateId } from "@/lib/studio/pack";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export interface Target {
  platform: Platform;
  template: TemplateId;
  cut: "dark" | "paper";
  slideCount: number;
}

const PLATFORM_LABEL: Record<Platform, string> = {
  instagram: "Instagram",
  x: "X",
  reddit: "Reddit",
  linkedin: "LinkedIn",
  shorts: "Shorts / TikTok",
};

/**
 * Toggle a template on, and it becomes a target. The cut alternates by default —
 * the feed rhythm rule says a grid of nine dark posts reads as one dark
 * rectangle, so the picker starts you off alternating rather than hoping you
 * remember.
 */
export function TargetPicker({
  value,
  onChange,
}: {
  value: Target[];
  onChange: (next: Target[]) => void;
}) {
  const isOn = (id: TemplateId) => value.some((t) => t.template === id);

  function toggle(id: TemplateId) {
    if (isOn(id)) {
      onChange(value.filter((t) => t.template !== id));
      return;
    }
    const spec = TEMPLATES[id];
    onChange([
      ...value,
      {
        platform: spec.platform,
        template: id,
        cut: value.length % 2 === 0 ? "dark" : "paper",
        slideCount: spec.multiSlide ? 5 : 1,
      },
    ]);
  }

  return (
    <div className="flex flex-col gap-4">
      {PLATFORMS.map((platform) => (
        <div key={platform} className="flex flex-col gap-2">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            {PLATFORM_LABEL[platform]}
          </Label>
          <div className="flex flex-wrap gap-2">
            {templatesFor(platform).map((spec) => (
              <button
                key={spec.id}
                type="button"
                onClick={() => toggle(spec.id)}
                aria-pressed={isOn(spec.id)}
                className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                  isOn(spec.id)
                    ? "border-foreground bg-foreground text-background"
                    : "border-border hover:bg-muted"
                }`}
              >
                {spec.label}
                <span className="ml-2 font-mono text-[11px] opacity-60">
                  {spec.w}×{spec.h}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((t) => (
            <Badge key={t.template} variant="secondary" className="font-mono">
              {t.template} · {t.cut}
              {t.slideCount > 1 ? ` · ${t.slideCount}` : ""}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Write `src/app/(app)/studio/canvas-preview.tsx`**

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { drawItem } from "@/lib/studio/render/draw";
import { TEMPLATES } from "@/lib/studio/render/templates";
import type { ContentPack } from "@/lib/studio/pack";
import { Button } from "@/components/ui/button";

export function CanvasPreview({
  pack,
  itemIndex,
  slideIndex,
  onSlideChange,
}: {
  pack: ContentPack;
  itemIndex: number;
  slideIndex: number;
  onSlideChange: (index: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const item = pack.items[itemIndex];
  const spec = item ? TEMPLATES[item.template] : null;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !item) return;
    let cancelled = false;
    // Fonts must be ready or measureText lies and the fitted size is wrong.
    document.fonts.ready
      .then(() => (cancelled ? null : drawItem(canvas, pack, itemIndex, slideIndex)))
      .then(() => !cancelled && setError(null))
      .catch((err) => !cancelled && setError(String(err?.message ?? err)));
    return () => {
      cancelled = true;
    };
  }, [pack, itemIndex, slideIndex, item]);

  async function download() {
    const canvas = ref.current;
    if (!canvas || !item) return;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pack.slug}-${item.template}-${slideIndex + 1}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!item || !spec) return null;

  return (
    <div className="flex flex-col gap-3">
      <canvas
        ref={ref}
        className="w-full rounded-[10px] border border-border bg-card"
        style={{ aspectRatio: `${spec.w} / ${spec.h}` }}
        role="img"
        aria-label={item.altText}
      />
      {error && (
        <p className="font-mono text-xs text-[hsl(var(--risk-high))]">{error}</p>
      )}
      <div className="flex items-center gap-2">
        {item.slides.map((slide) => (
          <button
            key={slide.index}
            type="button"
            onClick={() => onSlideChange(slide.index)}
            aria-current={slide.index === slideIndex}
            className={`h-8 w-8 rounded-[8px] border font-mono text-xs ${
              slide.index === slideIndex
                ? "border-foreground bg-foreground text-background"
                : "border-border"
            }`}
          >
            {slide.index + 1}
          </button>
        ))}
        <span className="ml-auto font-mono text-xs text-muted-foreground">
          {spec.w}×{spec.h}
        </span>
        <Button size="sm" onClick={download}>
          Download PNG
        </Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Write `src/app/(app)/studio/copy-editor.tsx`**

Every field is editable, and each slide lists the facts it cites with their
sources — the point is that a reviewer can check a number without leaving the
page.

```tsx
"use client";

import type { ContentPack, Fact } from "@/lib/studio/pack";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

export function CopyEditor({
  pack,
  itemIndex,
  slideIndex,
  onChange,
  onRegenerate,
  busy,
}: {
  pack: ContentPack;
  itemIndex: number;
  slideIndex: number;
  onChange: (next: ContentPack) => void;
  onRegenerate: () => void;
  busy: boolean;
}) {
  const item = pack.items[itemIndex];
  const slide = item?.slides[slideIndex];
  if (!item || !slide) return null;

  function patchSlide(patch: Record<string, unknown>) {
    const next = structuredClone(pack);
    Object.assign(next.items[itemIndex].slides[slideIndex], patch);
    onChange(next);
  }
  function patchItem(patch: Record<string, unknown>) {
    const next = structuredClone(pack);
    Object.assign(next.items[itemIndex], patch);
    onChange(next);
  }

  const cited = slide.factIds
    .map((id) => pack.facts.find((f) => f.id === id))
    .filter((f): f is Fact => Boolean(f));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">
          Slide {slideIndex + 1} of {item.slides.length}
        </Label>
        <Button size="sm" variant="outline" onClick={onRegenerate} disabled={busy}>
          {busy ? "Redrafting…" : "Redraft this item"}
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kicker">Kicker</Label>
        <Input
          id="kicker"
          value={slide.kicker ?? ""}
          onChange={(e) => patchSlide({ kicker: e.target.value || undefined })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="headline">Headline</Label>
        <Textarea
          id="headline"
          rows={2}
          value={slide.headline}
          onChange={(e) => patchSlide({ headline: e.target.value })}
        />
        <p className="font-mono text-xs text-muted-foreground">
          {slide.headline.length} / 70
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="body">Body</Label>
        <Textarea
          id="body"
          rows={3}
          value={slide.body ?? ""}
          onChange={(e) => patchSlide({ body: e.target.value || undefined })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="quote">Quoted clause</Label>
        <Textarea
          id="quote"
          rows={3}
          value={slide.quote ?? ""}
          onChange={(e) => patchSlide({ quote: e.target.value || undefined })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="caption">Caption</Label>
        <Textarea
          id="caption"
          rows={4}
          value={item.caption}
          onChange={(e) => patchItem({ caption: e.target.value })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="hashtags">Hashtags</Label>
        <Input
          id="hashtags"
          value={item.hashtags.join(" ")}
          onChange={(e) =>
            patchItem({
              hashtags: e.target.value.split(/\s+/).filter(Boolean),
            })
          }
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="alt">Alt text (required)</Label>
        <Textarea
          id="alt"
          rows={2}
          value={item.altText}
          onChange={(e) => patchItem({ altText: e.target.value })}
        />
      </div>

      {item.platform === "reddit" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="post-body">Reddit post body (markdown)</Label>
          <Textarea
            id="post-body"
            rows={8}
            value={item.body ?? ""}
            onChange={(e) => patchItem({ body: e.target.value || undefined })}
          />
        </div>
      )}

      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">
          Facts cited
        </Label>
        {cited.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No facts cited on this slide.
          </p>
        ) : (
          cited.map((f) => (
            <p key={f.id} className="font-mono text-xs text-muted-foreground">
              {f.id} = {f.value} — {f.source}
            </p>
          ))
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Write `src/app/(app)/studio/studio-client.tsx`**

The container: brief, targets, draft, preview, edit, plate, save, library.

```tsx
"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addPlateAction,
  deletePackAction,
  draftPack,
  regenerateItemAction,
  savePackAction,
} from "@/lib/studio/actions";
import type { ContentPack, Fact, PackSummary } from "@/lib/studio/pack";
import type { Violation } from "@/lib/studio/validate";
import { TEMPLATES } from "@/lib/studio/render/templates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TargetPicker, type Target } from "./target-picker";
import { CanvasPreview } from "./canvas-preview";
import { CopyEditor } from "./copy-editor";

export function StudioClient({
  packs,
  facts,
  imageReady,
  directions,
  scans,
}: {
  packs: PackSummary[];
  facts: Fact[];
  imageReady: boolean;
  directions: Array<{ id: string; label: string }>;
  scans: Array<{ id: string; label: string }>;
}) {
  const [brief, setBrief] = useState("");
  const [locale, setLocale] = useState<"en" | "ar">("en");
  const [scanId, setScanId] = useState("");
  const [targets, setTargets] = useState<Target[]>([]);
  const [pack, setPack] = useState<ContentPack | null>(null);
  const [violations, setViolations] = useState<Violation[]>([]);
  const [itemIndex, setItemIndex] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [direction, setDirection] = useState(directions[0]?.id ?? "");
  const [pending, start] = useTransition();

  function run(label: string, fn: () => Promise<void>) {
    start(async () => {
      try {
        await fn();
      } catch (err) {
        toast.error(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  }

  const plateAllowedHere =
    pack !== null && TEMPLATES[pack.items[itemIndex]?.template]?.plate === true;

  return (
    <div className="mx-auto grid max-w-[1600px] gap-6 px-4 py-8 lg:grid-cols-[320px_minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Brief</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Textarea
              rows={4}
              placeholder="What is this set about?"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />
            <div className="flex gap-2">
              {(["en", "ar"] as const).map((code) => (
                <Button
                  key={code}
                  size="sm"
                  variant={locale === code ? "default" : "outline"}
                  onClick={() => setLocale(code)}
                >
                  {code.toUpperCase()}
                </Button>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="scan">Ground in one scan (optional)</Label>
              <select
                id="scan"
                className="h-9 rounded-[8px] border border-border bg-background px-2 text-sm"
                value={scanId}
                onChange={(e) => setScanId(e.target.value)}
              >
                <option value="">Whole corpus</option>
                {scans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <TargetPicker value={targets} onChange={setTargets} />
            <Button
              disabled={pending || !brief.trim() || targets.length === 0}
              onClick={() =>
                run("Draft failed", async () => {
                  const result = await draftPack({
                    brief,
                    locale,
                    targets,
                    scanId: scanId || undefined,
                  });
                  setPack(result.pack);
                  setViolations(result.violations);
                  setItemIndex(0);
                  setSlideIndex(0);
                })
              }
            >
              {pending ? "Drafting…" : "Draft"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Facts available</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {facts.map((f) => (
              <p key={f.id} className="font-mono text-xs text-muted-foreground">
                {f.value} — {f.label}
              </p>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Library</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {packs.length === 0 && (
              <p className="text-sm text-muted-foreground">No packs yet.</p>
            )}
            {packs.map((p) => (
              <div key={p.slug} className="flex items-center gap-2">
                <a
                  className="flex-1 truncate font-mono text-xs hover:underline"
                  href={`/studio/export?pack=${p.slug}`}
                >
                  {p.slug}
                </a>
                <span className="font-mono text-xs text-muted-foreground">
                  {p.itemCount}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    run("Delete failed", async () => {
                      await deletePackAction(p.slug);
                      toast.success(`Deleted ${p.slug}`);
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        {pack ? (
          <>
            <div className="flex flex-wrap gap-2">
              {pack.items.map((item, i) => (
                <Button
                  key={`${item.template}-${i}`}
                  size="sm"
                  variant={i === itemIndex ? "default" : "outline"}
                  onClick={() => {
                    setItemIndex(i);
                    setSlideIndex(0);
                  }}
                >
                  {TEMPLATES[item.template].label}
                </Button>
              ))}
            </div>
            <CanvasPreview
              pack={pack}
              itemIndex={itemIndex}
              slideIndex={slideIndex}
              onSlideChange={setSlideIndex}
            />
            {violations.length > 0 && (
              <div className="rounded-[10px] border border-[hsl(var(--risk-high)/0.4)] p-3">
                <p className="mb-1 text-sm font-medium">
                  {violations.length} blocking issue
                  {violations.length === 1 ? "" : "s"}
                </p>
                {violations.map((v, i) => (
                  <p key={i} className="font-mono text-xs text-muted-foreground">
                    [{v.code}] {v.message}
                  </p>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setPack({
                    ...pack,
                    items: pack.items.map((it, i) =>
                      i === itemIndex
                        ? { ...it, cut: it.cut === "dark" ? "paper" : "dark" }
                        : it,
                    ),
                  })
                }
              >
                Cut: {pack.items[itemIndex].cut}
              </Button>
              <select
                aria-label="Image direction"
                disabled={!imageReady}
                className="h-9 rounded-[8px] border border-border bg-background px-2 text-sm disabled:opacity-50"
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
              >
                {directions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                disabled={pending || !plateAllowedHere || !imageReady}
                title={
                  !imageReady
                    ? "No image provider configured"
                    : plateAllowedHere
                      ? undefined
                      : "This template has no plate region"
                }
                onClick={() =>
                  run("Plate failed", async () => {
                    const saved = await savePackAction(pack);
                    if (!saved.ok) {
                      setViolations(saved.violations);
                      toast.error("Fix the blocking issues before adding a plate");
                      return;
                    }
                    const next = await addPlateAction({
                      slug: pack.slug,
                      itemIndex,
                      direction,
                    });
                    setPack(next);
                    toast.success("Plate generated");
                  })
                }
              >
                Generate plate
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  run("Save failed", async () => {
                    const result = await savePackAction(pack);
                    if (result.ok) {
                      setViolations([]);
                      toast.success(`Saved ${result.slug}`);
                    } else {
                      setViolations(result.violations);
                      toast.error(
                        `${result.violations.length} blocking issue(s)`,
                      );
                    }
                  })
                }
              >
                Save pack
              </Button>
              <a
                className="text-sm underline"
                href={`/studio/export?pack=${pack.slug}`}
              >
                Export all
              </a>
            </div>
            {!imageReady && (
              <p className="text-xs text-muted-foreground">
                No image provider configured — plates are unavailable. Add a base
                URL, model and key in{" "}
                <a className="underline" href="/admin">
                  Admin → Image provider
                </a>
                . Type-only templates work without one.
              </p>
            )}
          </>
        ) : (
          <div className="flex h-full min-h-[400px] items-center justify-center rounded-[10px] border border-dashed border-border">
            <p className="text-sm text-muted-foreground">
              Write a brief, pick some formats, press Draft.
            </p>
          </div>
        )}
      </div>

      <div>
        {pack && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Copy</CardTitle>
            </CardHeader>
            <CardContent>
              <CopyEditor
                pack={pack}
                itemIndex={itemIndex}
                slideIndex={slideIndex}
                busy={pending}
                onChange={setPack}
                onRegenerate={() =>
                  run("Redraft failed", async () => {
                    const saved = await savePackAction(pack);
                    if (!saved.ok) {
                      setViolations(saved.violations);
                      toast.error("Fix the blocking issues first");
                      return;
                    }
                    const next = await regenerateItemAction({
                      slug: pack.slug,
                      itemIndex,
                    });
                    setPack(next);
                  })
                }
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
```

`Generate plate` and `Redraft` save first because both server actions read the
pack from the store by slug. That is deliberate: it means the thing you plate is
the thing you reviewed, and it makes the linter unavoidable.

`imageReady` comes from `resolveImageConfig()` on the server, so the page never
ships the provider's base URL, model or key to the browser — only the boolean.
When it is false the direction picker and `Generate plate` are disabled and a line
under the row says why and where to fix it; the studio stays fully usable on the
five type-only templates. The `Cut: dark / paper` button flips the current item's
cut in place, which is how you honour the feed-rhythm rule ("alternate the dark
cut and the paper cut") after `TargetPicker`'s default alternation.

- [ ] **Step 7: Verify in the browser**

Start the dev server through the preview tooling, sign in as superadmin, open
`/studio`, and check:

1. `/studio` as a non-superadmin shows the access-denied panel, not the studio.
2. Pick "Score card" and "Statement", write a brief, press Draft — two items
   appear, the canvas renders, the score card's number, dial sweep and chip agree.
3. Edit a headline: the canvas updates as you type.
4. Type a fabricated figure into the caption and press Save — the save is refused
   and the violation names the number.
5. Pick a carousel with five slides: the filmstrip shows 1–5 and each renders.
6. Switch the brief to Arabic (AR) and draft: the canvas sets RTL and the
   wordmark in the footer stays Latin.
7. `Cut: dark` toggles to `paper` and the canvas ground and text invert with it.
8. With no image provider saved, the direction picker and `Generate plate` are
   disabled and the explanatory line is visible; `Generate plate` on `score-card`
   stays disabled even with a provider configured.
9. Download PNG produces a file at the template's exact pixel size.
10. Check the console and the network tab for errors, and confirm no request
    carries an API key.

- [ ] **Step 8: Commit**

```bash
git add "src/app/(app)/studio" src/lib/studio/render/draw.ts
git commit -m "feat: /studio page"
```

---

### Task 15: Export — one pack, everything you need to post

The export page is the second front door onto the same `drawItem`. It downloads a
PNG per slide and writes the copy as a text block you can paste. With `&auto=1`
it runs the whole pass itself, which is what the CLI links to for pixels.

**Files:**
- Create: `src/app/(app)/studio/export/page.tsx`
- Create: `src/app/(app)/studio/export/export-client.tsx`
- Create: `src/lib/studio/export-text.ts`
- Create: `src/lib/studio/export-text.test.ts`

**Interfaces:**
- Consumes: `drawItem` from `@/lib/studio/render/draw`; `TEMPLATES`; `getStudioStore`.
- Produces:
  ```ts
  export function assetFileName(pack: ContentPack, itemIndex: number, slideIndex: number): string;
  export function itemCopyBlock(pack: ContentPack, itemIndex: number): string;
  export function packCopyBlock(pack: ContentPack): string;
  ```

- [ ] **Step 1: Write the failing test**

Create `src/lib/studio/export-text.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { assetFileName, itemCopyBlock, packCopyBlock } from "./export-text";
import type { ContentPack } from "./pack";

const pack: ContentPack = {
  slug: "2026-08-31-corpus",
  createdAt: "2026-08-31T09:00:00.000Z",
  brief: "Corpus update",
  locale: "en",
  factPackId: "fp_1",
  facts: [
    {
      id: "scans.total",
      label: "documents scanned",
      value: 412,
      subject: null,
      source: "scans row count",
    },
  ],
  items: [
    {
      platform: "instagram",
      template: "ig-carousel",
      cut: "dark",
      caption: "412 documents read.",
      hashtags: ["#privacy", "#terms"],
      altText: "Carousel cover reading 412 documents read",
      slides: [
        { index: 0, headline: "412 read", factIds: ["scans.total"] },
        { index: 1, headline: "Here is what we found", factIds: [] },
      ],
      plate: null,
    },
    {
      platform: "reddit",
      template: "reddit-image",
      cut: "paper",
      caption: "What 412 documents say",
      hashtags: [],
      altText: "A card reading 412",
      body: "We read 412 documents.\n\nHere is the short version.",
      slides: [{ index: 0, headline: "412 documents", factIds: ["scans.total"] }],
      plate: null,
    },
  ],
};

describe("assetFileName", () => {
  it("numbers slides from one and names the template", () => {
    expect(assetFileName(pack, 0, 0)).toBe("2026-08-31-corpus-1-ig-carousel-01.png");
    expect(assetFileName(pack, 0, 1)).toBe("2026-08-31-corpus-1-ig-carousel-02.png");
  });

  it("keeps the item ordinal so two items of one template never collide", () => {
    expect(assetFileName(pack, 1, 0)).toBe("2026-08-31-corpus-2-reddit-image-01.png");
  });
});

describe("itemCopyBlock", () => {
  it("puts the caption, hashtags and alt text in a paste-ready order", () => {
    const block = itemCopyBlock(pack, 0);
    expect(block).toContain("412 documents read.");
    expect(block).toContain("#privacy #terms");
    expect(block).toContain("ALT: Carousel cover reading 412 documents read");
  });

  it("omits the hashtag line when there are none", () => {
    expect(itemCopyBlock(pack, 1)).not.toContain("#");
  });

  it("includes the markdown body for a Reddit item", () => {
    expect(itemCopyBlock(pack, 1)).toContain("We read 412 documents.");
  });

  it("lists the alt text once per item, not once per slide", () => {
    const block = itemCopyBlock(pack, 0);
    expect(block.match(/ALT:/g)).toHaveLength(1);
  });
});

describe("packCopyBlock", () => {
  it("separates items with a rule and heads each one with its file prefix", () => {
    const block = packCopyBlock(pack);
    expect(block).toContain("2026-08-31-corpus-1-ig-carousel");
    expect(block).toContain("2026-08-31-corpus-2-reddit-image");
    expect(block.split("\n---\n")).toHaveLength(2);
  });

  it("names the facts at the foot so a reviewer can check every number", () => {
    expect(packCopyBlock(pack)).toContain("scans.total = 412 (scans row count)");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/studio/export-text.test.ts`
Expected: FAIL — cannot resolve `./export-text`.

- [ ] **Step 3: Implement `src/lib/studio/export-text.ts`**

```ts
import { TEMPLATES } from "./render/templates";
import type { ContentPack } from "./pack";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * `<slug>-<item ordinal>-<template>-<slide>.png`. The item ordinal is there
 * because one pack can hold two items of the same template (a dark cut and a
 * paper cut), and a downloads folder has no way to tell them apart without it.
 */
export function assetFileName(
  pack: ContentPack,
  itemIndex: number,
  slideIndex: number,
): string {
  const item = pack.items[itemIndex];
  return `${pack.slug}-${itemIndex + 1}-${item.template}-${pad2(slideIndex + 1)}.png`;
}

export function itemCopyBlock(pack: ContentPack, itemIndex: number): string {
  const item = pack.items[itemIndex];
  const spec = TEMPLATES[item.template];
  const lines: string[] = [
    `${pack.slug}-${itemIndex + 1}-${item.template}  ·  ${spec.label}  ·  ${spec.w}×${spec.h}  ·  ${item.cut}`,
    "",
    item.caption,
  ];
  if (item.hashtags.length > 0) lines.push("", item.hashtags.join(" "));
  lines.push("", `ALT: ${item.altText}`);
  if (item.body) lines.push("", "BODY (markdown):", "", item.body);
  return lines.join("\n");
}

export function packCopyBlock(pack: ContentPack): string {
  const items = pack.items
    .map((_, i) => itemCopyBlock(pack, i))
    .join("\n\n---\n\n");
  const facts = pack.facts
    .map((f) => `  ${f.id} = ${f.value} (${f.source})`)
    .join("\n");
  return `${items}\n\nFACTS USED\n${facts}\n`;
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/studio/export-text.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Write `src/app/(app)/studio/export/page.tsx`**

```tsx
import { redirect, notFound } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getStudioStore } from "@/lib/studio/store";
import { ExportClient } from "./export-client";

export const dynamic = "force-dynamic";

export default async function ExportPage({
  searchParams,
}: {
  searchParams: { pack?: string; auto?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  // 404 rather than an access-denied panel: this route must not confirm a slug
  // to a signed-in non-superadmin.
  if (user.role !== "superadmin") notFound();

  const slug = searchParams.pack?.trim();
  if (!slug) notFound();
  const pack = await getStudioStore().getPack(slug);
  if (!pack) notFound();

  return <ExportClient pack={pack} auto={searchParams.auto === "1"} />;
}
```

- [ ] **Step 6: Write `src/app/(app)/studio/export/export-client.tsx`**

```tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { drawItem } from "@/lib/studio/render/draw";
import { assetFileName, packCopyBlock } from "@/lib/studio/export-text";
import { TEMPLATES } from "@/lib/studio/render/templates";
import type { ContentPack } from "@/lib/studio/pack";
import { Button } from "@/components/ui/button";

interface Job {
  itemIndex: number;
  slideIndex: number;
  name: string;
}

function jobsFor(pack: ContentPack): Job[] {
  const jobs: Job[] = [];
  pack.items.forEach((item, itemIndex) => {
    item.slides.forEach((slide) => {
      jobs.push({
        itemIndex,
        slideIndex: slide.index,
        name: assetFileName(pack, itemIndex, slide.index),
      });
    });
  });
  return jobs;
}

function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ExportClient({
  pack,
  auto,
}: {
  pack: ContentPack;
  auto: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [jobs] = useState(() => jobsFor(pack));
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = packCopyBlock(pack);

  const runAll = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRunning(true);
    setError(null);
    setDone(0);
    try {
      // measureText lies until the faces are loaded, and a wrong measurement
      // means a wrong fitted size.
      await document.fonts.ready;
      for (const job of jobs) {
        await drawItem(canvas, pack, job.itemIndex, job.slideIndex);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), "image/png"),
        );
        if (!blob) throw new Error(`toBlob failed for ${job.name}`);
        triggerDownload(blob, job.name);
        setDone((n) => n + 1);
        // Browsers throttle a burst of programmatic downloads; a short gap is
        // what makes a set of twenty all land on disk.
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }, [jobs, pack]);

  useEffect(() => {
    if (auto) void runAll();
  }, [auto, runAll]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="font-mono text-lg">{pack.slug}</h1>
        <p className="text-sm text-muted-foreground">{pack.brief}</p>
      </div>

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={runAll} disabled={running}>
          {running
            ? `Exporting ${done}/${jobs.length}…`
            : `Download ${jobs.length} PNGs`}
        </Button>
        <Button
          variant="outline"
          onClick={() => void navigator.clipboard.writeText(copy)}
        >
          Copy all text
        </Button>
        {!running && done > 0 && done === jobs.length && (
          <span className="font-mono text-xs text-muted-foreground">done</span>
        )}
      </div>

      {error && (
        <p className="font-mono text-xs text-[hsl(var(--risk-high))]">{error}</p>
      )}

      <ul className="flex flex-col gap-1">
        {jobs.map((job, i) => {
          const spec = TEMPLATES[pack.items[job.itemIndex].template];
          return (
            <li
              key={job.name}
              className="flex items-center gap-2 font-mono text-xs text-muted-foreground"
            >
              <span className={i < done ? "text-foreground" : ""}>
                {i < done ? "✓" : "·"}
              </span>
              <span className="truncate">{job.name}</span>
              <span className="ml-auto">
                {spec.w}×{spec.h}
              </span>
            </li>
          );
        })}
      </ul>

      <pre className="overflow-x-auto whitespace-pre-wrap rounded-[10px] border border-border p-4 text-xs">
        {copy}
      </pre>
    </div>
  );
}
```

No zip file: `jszip` would be a new dependency, and a sequential run of
`a.download` clicks puts the same files in the same folder.

- [ ] **Step 7: Verify in the browser**

Open `/studio/export?pack=<a saved slug>` and check:

1. Every slide of every item is listed with its pixel size — a five-slide
   carousel plus two single-slide items is seven rows.
2. `Download` writes one PNG per row, named as the list shows, at full size.
3. `Copy all text` puts the caption block on the clipboard, facts included.
4. `?auto=1` starts the pass with no click — this is the URL the CLI prints.
5. A slug that does not exist returns 404, and so does the page for a signed-in
   non-superadmin.

- [ ] **Step 8: Commit**

```bash
git add "src/app/(app)/studio/export" src/lib/studio/export-text.ts src/lib/studio/export-text.test.ts
git commit -m "feat: studio export"
```

---

### Task 16: The CLI

The headless half. It drafts, lints and lists packs from a terminal against the
same `StudioStore`, so a pack made here opens in `/studio`, and it prints the
export URL for pixels — rasterising needs a canvas and the constraints forbid
installing one.

**Files:**
- Create: `scripts/studio.mjs`
- Modify: `package.json` (one script line)

**Interfaces:**
- Consumes: `buildFactPack`, `draftItems`, `assemblePack`, `lintPack`,
  `getStudioStore`, `TEMPLATES`, `templatesFor`. It deliberately does **not**
  import `actions.ts`: that module is `"use server"` and carries the session
  gate, and a CLI has no session. The gate it relies on instead is filesystem
  and service-role access.
- Produces: the `studio` npm script.

- [ ] **Step 1: Add the script to `package.json`**

In `"scripts"`, after the existing entries:

```json
"studio": "tsx scripts/studio.mjs"
```

- [ ] **Step 2: Write `scripts/studio.mjs`**

```js
/**
 * Content studio CLI. Run through tsx so it can import the same TypeScript
 * modules the app uses:
 *
 *   npm run studio -- templates
 *   npm run studio -- draft "Corpus update" --targets score-card,statement
 *   npm run studio -- from-scan <scanId> --targets score-card
 *   npm run studio -- calendar "Weekly set" --days 5
 *   npm run studio -- translate <slug> --locale ar
 *   npm run studio -- lint <slug>
 *   npm run studio -- list
 *
 * Pixels come from the browser: this prints a /studio/export URL, because
 * rendering needs a canvas and this repo installs no native one.
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });

import { buildFactPack } from "../src/lib/studio/facts";
import { draftItems } from "../src/lib/studio/copy";
import { assemblePack } from "../src/lib/studio/assemble";
import { lintPack } from "../src/lib/studio/validate";
import { getStudioStore } from "../src/lib/studio/store";
import { TEMPLATES, templatesFor } from "../src/lib/studio/render/templates";

const BASE_URL = process.env.STUDIO_BASE_URL ?? "http://localhost:3000";

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = "true";
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return { positional, flags };
}

/**
 * `--targets score-card,ig-post`. Leaving `--cut` off alternates dark and paper
 * across the list, which is the feed-rhythm rule applied by the tool instead of
 * by memory.
 */
function resolveTargets(spec, cutFlag, slidesFlag) {
  const ids = String(spec ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    throw new Error(
      `--targets is required. Available: ${Object.keys(TEMPLATES).join(", ")}`,
    );
  }
  return ids.map((id, i) => {
    const template = TEMPLATES[id];
    if (!template) throw new Error(`unknown template: ${id}`);
    return {
      platform: template.platform,
      template: id,
      cut: cutFlag ?? (i % 2 === 0 ? "dark" : "paper"),
      slideCount: template.multiSlide ? Number(slidesFlag ?? 5) : 1,
    };
  });
}

async function makePack({ brief, locale, targets, scanId }) {
  const factPack = await buildFactPack({ scanId });
  const items = await draftItems({
    brief,
    locale,
    facts: factPack.facts,
    targets,
  });
  const pack = assemblePack({
    brief,
    locale,
    facts: factPack.facts,
    factPackId: factPack.id,
    items,
    now: new Date(),
  });
  const violations = lintPack(pack);
  if (violations.length > 0) {
    for (const v of violations) console.error(`  [${v.code}] ${v.message}`);
    throw new Error(`${violations.length} blocking violation(s); nothing saved`);
  }
  await getStudioStore().savePack(pack);
  console.log(`saved ${pack.slug} — ${pack.items.length} item(s)`);
  console.log(`pixels: ${BASE_URL}/studio/export?pack=${pack.slug}&auto=1`);
  return pack;
}

const USAGE = [
  "usage: npm run studio -- <command>",
  "",
  '  draft "<brief>" --targets <ids> [--cut dark|paper] [--slides n] [--locale en|ar]',
  '  from-scan <scanId> --targets <ids> [--brief "..."]',
  '  calendar "<brief>" --days 5 [--targets <ids>]',
  "  translate <slug> --locale ar",
  "  lint <slug>",
  "  list",
  "  templates",
].join("\n");

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [command, ...rest] = positional;
  const locale = flags.locale === "ar" ? "ar" : "en";
  const targets = (spec, cut) => resolveTargets(spec, cut, flags.slides);

  switch (command) {
    case "draft": {
      const brief = rest.join(" ").trim();
      if (!brief) throw new Error('usage: draft "<brief>" --targets a,b');
      await makePack({ brief, locale, targets: targets(flags.targets, flags.cut) });
      break;
    }

    case "from-scan": {
      const scanId = rest[0];
      if (!scanId) throw new Error("usage: from-scan <scanId> --targets a,b");
      await makePack({
        brief: flags.brief ?? `Scan report ${scanId}`,
        locale,
        targets: targets(flags.targets ?? "score-card", flags.cut),
        scanId,
      });
      break;
    }

    case "calendar": {
      // One pack per day, rotating the format and alternating the cut.
      const brief = rest.join(" ").trim() || "Weekly set";
      const days = Number(flags.days ?? 5);
      const rotation = (
        flags.targets ?? "score-card,ig-post,statement,x-card,li-doc"
      )
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      for (let day = 0; day < days; day += 1) {
        const id = rotation[day % rotation.length];
        console.log(`day ${day + 1}: ${id}`);
        await makePack({
          brief: `${brief} — day ${day + 1}`,
          locale,
          targets: targets(id, day % 2 === 0 ? "dark" : "paper"),
        });
      }
      break;
    }

    case "translate": {
      const slug = rest[0];
      if (!slug) throw new Error("usage: translate <slug> --locale ar");
      const source = await getStudioStore().getPack(slug);
      if (!source) throw new Error(`no pack: ${slug}`);
      // Arabic copy is written, not converted: redraft the same formats against
      // the same facts in the target locale rather than translating strings.
      await makePack({
        brief: source.brief,
        locale,
        targets: source.items.map((item) => ({
          platform: item.platform,
          template: item.template,
          cut: item.cut,
          slideCount: item.slides.length,
        })),
      });
      break;
    }

    case "lint": {
      const slug = rest[0];
      if (!slug) throw new Error("usage: lint <slug>");
      const pack = await getStudioStore().getPack(slug);
      if (!pack) throw new Error(`no pack: ${slug}`);
      const violations = lintPack(pack);
      if (violations.length === 0) {
        console.log(`${slug}: clean`);
      } else {
        for (const v of violations) console.error(`[${v.code}] ${v.message}`);
        process.exitCode = 1;
      }
      break;
    }

    case "list": {
      const packs = await getStudioStore().listPacks();
      if (packs.length === 0) console.log("no packs");
      for (const p of packs) {
        console.log(`${p.slug}\t${p.itemCount}\t${p.locale}\t${p.createdAt}`);
      }
      break;
    }

    case "templates": {
      for (const spec of Object.values(TEMPLATES)) {
        console.log(
          [
            spec.id,
            spec.platform,
            `${spec.w}×${spec.h}`,
            spec.multiSlide ? "multi" : "single",
            spec.plate ? "plate" : "type-only",
          ].join("\t"),
        );
      }
      break;
    }

    default: {
      const counts = ["instagram", "x", "reddit", "linkedin", "shorts"]
        .map((p) => `${p}(${templatesFor(p).length})`)
        .join(" ");
      console.log(`${USAGE}\n\n  platforms: ${counts}`);
      if (command) process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
```

- [ ] **Step 3: Exercise the CLI**

```bash
npm run studio -- templates
```

Expected: eleven rows, each with a platform, an exact pixel size, single/multi
and plate/type-only.

```bash
npm run studio -- list
```

Expected: `no packs` on a clean checkout, otherwise the saved slugs.

```bash
npm run studio -- draft "Corpus update" --targets score-card,statement
```

Expected: with a provider configured, `saved 2026-08-31-corpus-update — 2 item(s)`
and the export URL. With no provider, `copy_no_provider` and nothing saved.

```bash
npm run studio -- draft "x" --targets nope
```

Expected: `unknown template: nope`, exit code 1, no AI call made.

- [ ] **Step 4: Confirm the two halves share one library**

Open `/studio` in the browser. The pack just drafted from the terminal appears in
the Library column. This is the "website and local browser" requirement in one
check: same store, two front doors.

- [ ] **Step 5: Commit**

```bash
git add scripts/studio.mjs package.json
git commit -m "feat: content studio CLI"
```

---

### Task 17: The Claude skill

The front door for "make me a post". It teaches the grounded-only rule, points at
the CLI and the UI, and carries four reference files so the skill body stays short
enough to be read every time.

**Files:**
- Create: `.claude/skills/itsflag-content/SKILL.md`
- Create: `.claude/skills/itsflag-content/references/voice.md`
- Create: `.claude/skills/itsflag-content/references/platforms.md`
- Create: `.claude/skills/itsflag-content/references/facts.md`
- Create: `.claude/skills/itsflag-content/references/image-directions.md`
- Modify: `README.md` (a Content studio section)

**Interfaces:**
- Consumes: nothing at runtime — these are documents. Every command they name
  must exist by the end of Task 16, and every template id must appear in
  `TEMPLATES`.
- Produces: an invocable skill, `itsflag-content`.

- [ ] **Step 1: Write `.claude/skills/itsflag-content/SKILL.md`**

````markdown
---
name: itsflag-content
description: Use when producing ItsFlag AI social content — posts, carousels, X threads, Reddit posts, LinkedIn documents or story covers — or when planning a content calendar, writing captions from scan data, or generating brand imagery. Enforces grounded-only numbers and the Evidence design system.
---

# ItsFlag AI content

Every post is evidence. One number, one clause, one finding — from the database,
never invented.

## The one rule

**Every number in every caption, headline and body must come from the fact pack.**
Not "thousands of documents", not "most sites", not a rounded figure. If a number
is not in the fact pack, the sentence does not ship. A validator enforces this and
refuses the save, so writing around it only costs a round trip.

Read `references/facts.md` before drafting.

## Workflow

1. **See what exists.** `npm run studio -- list` for packs,
   `npm run studio -- templates` for the eleven formats.
2. **Choose formats.** Read `references/platforms.md`. Alternate the dark cut and
   the paper cut across a set — nine dark posts read as one dark rectangle.
3. **Draft.**

   ```bash
   npm run studio -- draft "<brief>" --targets score-card,ig-post,x-card
   ```

   For one scan:

   ```bash
   npm run studio -- from-scan <scanId> --targets score-card,reddit-image
   ```

   For a week:

   ```bash
   npm run studio -- calendar "<theme>" --days 5
   ```

4. **Fix violations.** A refused save prints `[code] message` per problem. An
   `ungrounded-number` means the draft invented a figure — redraft it. Do not
   hand-edit the number into something that happens to pass.
5. **Render.** Open the printed `/studio/export?pack=<slug>&auto=1` URL. Pixels
   need a browser canvas; there is no headless rasteriser in this repo.
6. **Review before posting.** The score, the dial sweep and the band chip must
   agree. The alt text must describe the image. One red word per card.

## The studio UI

`/studio` (superadmin only) is the same machine with a preview: brief on the left,
canvas in the middle, copy editor on the right. Use it when the copy needs
hand-work or a plate; use the CLI when you want a whole set in one command. Both
write to the same pack library, deployed or local.

## Images

A plate is an optional, textless, duotone background — never the subject. Only
six of the eleven templates have a plate region (`ig-post`, `ig-portrait`,
`ig-story`, `x-card`, `reddit-image`, `short-cover`); the other five are
type-only by design — the score card and the statement card especially, because
the score is the hero and decoration around it is a brand misuse. Read
`references/image-directions.md` and pick one of the ten directions.
Never write a freehand image prompt: the direction library is what stops a
generated image from introducing a fourth chroma.

The image provider (base URL, model, key) is configured in Admin → Image provider
and encrypted at rest. If it is unset, `plate_no_provider` is the correct outcome,
not a reason to skip the plate silently.

## Voice

Read `references/voice.md`. In short: short sentences, concrete nouns, the finding
then the consequence. Never say a clause is illegal. Never characterise a company
beyond quoting its own document. Never promise legal advice.

## Do not

- Invent a number, a percentage, a partner count or a date.
- Recolour the pennant, put the staff in red, or use red for anything but the mark
  and a high finding.
- Machine-translate Arabic copy — draft it in Arabic with `--locale ar`.
- Translate the wordmark. "ItsFlag" stays Latin in both locales.
- Add a dependency in order to render a PNG.
````

- [ ] **Step 2: Write `references/voice.md`**

```markdown
# Voice

Short sentences. Concrete nouns. The finding, then the consequence.

## Say

- "They can change the terms at any time, without telling you."
- "Your data is shared with 41 named partners."
- "Deletion requests are honoured within 30 days."
- "14 clauses flagged · 4 high severity."

## Don't say

- "This website may potentially engage in practices that could be considered
  unfavourable." — hedged into meaninglessness.
- "🚨 SHOCKING things hidden in TikTok's terms!" — prosecutorial, never hysterical.
- "Leverage AI-powered insights to optimise your legal risk posture." — nobody
  talks like this.

## Taglines (approved; do not invent more)

- Read the fine print, instantly.
- Nobody reads the terms. We do.
- One number. Every clause.

## Hard limits

- Never state or imply that a clause is illegal, unlawful or a violation.
- Never characterise a company as a wrongdoer beyond quoting its own document.
- Never promise, imply or approximate legal advice.
- Never say "guarantee", "always" or "never" about what a company will do.
- Quote the clause; do not editorialise the company.

The linter rejects `legal-claim` and `hype` matches, so these are enforced rather
than advisory.

## Arabic

Arabic copy is written, not converted. Draft with `--locale ar` so the model
composes in Arabic. Numbers stay Western digits in both locales, set in mono. The
wordmark stays Latin.
```

- [ ] **Step 3: Write `references/platforms.md`**

```markdown
# Platforms and templates

`npm run studio -- templates` prints this list live. Sizes are exact: the canvas
*is* the size, so there is no scaling step anywhere.

| id | platform | size | slides | plate | use |
| --- | --- | --- | --- | --- | --- |
| `score-card` | instagram | 1080×1080 | 1 | no | the product's actual output — the highest-value format |
| `statement` | instagram | 1080×1080 | 1 | no | one quoted clause, paper cut |
| `ig-post` | instagram | 1080×1080 | 1 | yes | plate on top, type below |
| `ig-portrait` | instagram | 1080×1350 | 1 | yes | feed-dominant crop |
| `ig-carousel` | instagram | 1080×1350 | 2–10 | no | cover then findings, index rail |
| `ig-story` | instagram | 1080×1920 | 1 | yes | safe area 260px top and bottom |
| `x-card` | x | 1600×900 | 1 | yes | type column left, plate column right |
| `x-thread-card` | x | 1600×900 | 2–10 | no | one card per thread post, optional dial |
| `reddit-image` | reddit | 1200×630 | 1 | yes | pair it with a markdown `body` |
| `li-doc` | linkedin | 1200×1500 | 2–10 | no | paper, a rule under every headline |
| `short-cover` | shorts | 1080×1920 | 1 | yes | centred, fitted type |

## Composing a set

- **Alternate cuts.** `--cut` forces one; leaving it off alternates dark and paper
  across the targets, which is brand guidelines §8 applied automatically.
- **One accent per composition.** Do not stack teal, amber and red for variety —
  the linter flags `two-accents`.
- **Carousels:** slide 1 is the claim, the middle slides are the findings, the last
  slide is what to do about it. 5 slides is the default, 10 the ceiling.
- **Reddit** needs both an image and a markdown `body`. A Reddit image with no body
  is half a post.
- **Threads:** one `x-thread-card` per post, numbered by the index rail. Keep a
  thread under six cards.
- **Hashtags:** 8 maximum, lowercase, no spaces, each starting `#`. Enforced as
  `hashtag-count` and `hashtag-format`.
- **Alt text is required** on every item, and it describes the image, not the
  caption.
```

- [ ] **Step 4: Write `references/facts.md`**

```markdown
# The fact pack

The only numbers allowed in generated copy. Built from the database at draft time
and inlined into the pack, so a pack renders the same a month later even as the
corpus grows.

## Corpus facts (no scan id)

| id | meaning |
| --- | --- |
| `registry.total` | site entries in the registry |
| `scans.total` | documents scanned |
| `scans.avgScore` | mean toxicity score, rounded |
| `scans.band.high` | scans scoring 67–100 |
| `scans.band.medium` | scans scoring 34–66 |
| `scans.band.low` | scans scoring 0–33 |
| `scans.worst` | the highest score; `subject` is its domain |
| `scans.best` | the lowest score; `subject` is its domain |
| `findings.high` | high-severity findings across all scans |
| `findings.top1` … `top3` | the three most common finding categories |

## Single-scan facts (`from-scan <id>`)

| id | meaning |
| --- | --- |
| `scan.score` | that document's toxicity score |
| `scan.findings` | total findings |
| `scan.findings.high` / `.medium` / `.low` | findings per band |

## What the validator allows

Every number in the copy must be one of:

1. A fact value from the pack.
2. A structural number of the scale: 0, 33, 34, 66, 67, 100.
3. A four-digit year, 1900–2100.
4. A small ordinal, 1–10 (slide numbers, list positions).

Anything else is `ungrounded-number` and the save is refused. There is exactly one
automatic retry on the fallback model; after that the draft comes back to you.

## Bands

Fixed in `src/lib/types.ts`. ≥67 high (Flag Red), ≥34 medium (Signal Amber), else
low (Verified Teal). These are the scale, not findings — do not write prose facts
about them.
```

- [ ] **Step 5: Write `references/image-directions.md`**

```markdown
# Image directions

A plate is a background, not the subject: textless, near-monochrome, one soft light
source, the subject pushed into the outer third so the centre stays quiet for type.
The renderer then flattens it — grayscale, 55% alpha, an ink multiply, a 22% accent
screen and a scrim. A plate physically cannot introduce a fourth chroma.

Pick a direction id; never write a freehand prompt.

| id | what it is |
| --- | --- |
| `document-macro` | extreme close-up of printed paper, shallow depth of field |
| `fine-print-wall` | a wall of unreadable dense text, flattened |
| `paper-texture` | raking light across a blank sheet's fibre |
| `screen-glow` | an unreadable lit panel in a dark room |
| `terms-scroll` | a long sheet curling away from the camera |
| `architecture-dusk` | plain concrete geometry at last light |
| `signature-line` | a ruled line and an empty box, macro |
| `checkbox-macro` | one small empty checkbox, off-centre |
| `halftone-sky` | overcast sky rendered as coarse print dots |
| `redaction` | printed lines interrupted by solid bars |

## Which templates take a plate

`ig-post`, `ig-portrait`, `ig-story`, `x-card`, `reddit-image`, `short-cover` —
six of the eleven. Not `score-card` or `statement`: the score and the quoted
clause are the hero, and a background behind either is decoration the brand
forbids. Not `ig-carousel`, `x-thread-card` or `li-doc` either — those are
type-only on purpose. In every one of the five cases `plate-not-allowed` is the
linter refusing to let a plate be attached, not a bug.

## Never

- Text, words, letters or numbers in the image.
- A logo, watermark, signage, UI, chart or graph.
- People, faces or hands.
- Gavels, scales, columns, seals — legal-authority theatre.
- Sirens, skulls, hazard tape — fear imagery.
- Sparkles, orbs, meshes, gradients — generic AI iconography.
- Saturated colour of any kind.
```

- [ ] **Step 6: Document it in `README.md`**

Add after the existing setup section:

```markdown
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
```

- [ ] **Step 7: Check the skill against the code**

Every claim in the skill must be true of what shipped:

```bash
npm run studio -- templates
```

Compare the output with the table in `references/platforms.md` — eleven rows, the
same ids, the same sizes, the same slides and plate columns. Then check the six
plate-capable ids in `references/image-directions.md` match, and that the ten
direction ids match `IMAGE_DIRECTIONS` in `src/lib/studio/prompts/image.ts`. A
reference file that lies is worse than no reference file.

- [ ] **Step 8: Invoke the skill end to end**

In a fresh Claude session in this repo, ask for "three ItsFlag posts about the
worst-scoring site we've scanned". The skill should load, read `facts.md`, run the
CLI, and hand back the export URL — with no invented numbers.

- [ ] **Step 9: Commit**

```bash
git add .claude/skills/itsflag-content README.md
git commit -m "docs: itsflag-content skill"
```

---

## Done when

- [ ] `npm test` passes, including every studio suite from Tasks 1–16.
- [ ] `npx tsc --noEmit` and `npm run build` are clean.
- [ ] `/studio` is reachable as superadmin, shows the access-denied panel for a
      signed-in non-superadmin, and redirects an anonymous visitor to `/login`.
- [ ] All eleven templates render at their exact pixel sizes in the preview, and
      the downloaded PNG matches the preview.
- [ ] A fabricated number is refused at save time, and the violation names the
      number.
- [ ] An Arabic pack renders RTL with the wordmark still Latin.
- [ ] A plate generated through the UI-configured provider is duotone, textless and
      confined to its region; a plate request on a type-only template is refused.
- [ ] `npm run studio -- draft …` saves a pack that appears in `/studio`, and the
      same pack library is visible whether the app runs deployed or locally.
- [ ] No new runtime dependency appears in `package.json`.
- [ ] No API key appears in any pack, log, client bundle or committed file.

