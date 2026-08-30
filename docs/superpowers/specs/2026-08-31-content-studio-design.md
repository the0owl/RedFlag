# Content Studio — design

**Date:** 2026-08-31 · **Status:** approved design, not yet implemented
**Scope:** a content-creation machine for the ItsFlag AI brand — a Claude skill,
a superadmin-gated studio UI, a platform template set, AI-generated copy, and
AI-generated image plates.

---

## 1. Goal

Turn a one-line brief into publishable social content — captions, hashtags,
carousel slides, Reddit bodies, alt text and PNGs — without inventing a single
statistic and without breaking the "Evidence" brand system documented in
`brand/BRAND-GUIDELINES.md`.

**Non-goals (v1):** scheduling, posting to platform APIs (OAuth per platform +
a queue — a separate project), analytics, multi-user collaboration.

## 2. Decisions taken

| Question | Decision |
| --- | --- |
| Where the UI lives | Both: a `/studio` route in the app **and** a headless CLI the Claude skill drives |
| Platforms in v1 | Instagram (post, portrait, carousel, story), X (single + thread cards), Reddit (text body + image), LinkedIn doc + short-video cover |
| Fact policy | **Grounded-only** — every number in generated copy must come from the database, enforced by a validator, not by prompt wording |
| Image generation | In scope. Provider configured **through the UI** exactly like the scan provider: base URL + model name + API key, AES-256-GCM encrypted at rest. Never in code, never in env. |

## 3. Architecture

```
brief ──▶ facts.ts ──▶ copy.ts ──▶ ContentPack JSON ──▶ render/*.ts ──▶ PNG
          (DB rows)     (chat AI)   content/packs/*.json  (canvas 2D)
                            │              ▲   ▲
                    image.ts│              │   └── /studio  (edit · preview · export)
                  (image AI) └── plates ───┘   └────── Claude skill (draft · batch)
```

The **ContentPack JSON file is the integration point.** The Claude skill writes
one; `/studio` lists, edits, previews and exports it. Neither owns the other —
which is what makes "both surfaces" cheap instead of two implementations.

### Module map

| Path | Job |
| --- | --- |
| `src/lib/ai/request.ts` | `requestChatJson` — **moved verbatim** out of `src/lib/analysis/ai.ts`, which then imports it back |
| `src/lib/ai/image.ts` | `resolveImageConfig()` + `generateImage()` against an OpenAI-compatible `/images/generations` |
| `src/lib/studio/pack.ts` | `ContentPack` types + zod-style schema validation |
| `src/lib/studio/facts.ts` | Build a `FactPack` from the database |
| `src/lib/studio/copy.ts` | Draft a pack from a brief + facts (chat provider) |
| `src/lib/studio/validate.ts` | Numeric grounding validator + brand linter |
| `src/lib/studio/prompts/copy.ts` | Copy system prompts, per platform and locale |
| `src/lib/studio/prompts/image.ts` | Image system prompts — the art-direction library |
| `src/lib/studio/render/*.ts` | One pure `draw(ctx, spec, tokens)` per template |
| `src/lib/studio/render/tokens.ts` | Hex palette + type ramp, mirrored from `globals.css` |
| `src/app/(app)/studio/page.tsx` | The authoring UI, superadmin-gated server-side |
| `src/app/(app)/studio/export/page.tsx` | Batch export pass (`?pack=<slug>&auto=1`) |
| `src/lib/studio/actions.ts` | Server actions: draft, save, generate plate, list packs |
| `scripts/studio.mjs` | The headless CLI the Claude skill calls |
| `.claude/skills/itsflag-content/` | The skill: `SKILL.md` + `references/` |

## 4. The ContentPack

One JSON file per content batch, `content/packs/<YYYY-MM-DD>-<slug>.json`:

```ts
interface ContentPack {
  slug: string;
  createdAt: string;          // ISO
  brief: string;              // what you asked for, verbatim
  locale: "en" | "ar";
  factPackId: string;         // which snapshot of the DB grounded this
  facts: Fact[];              // the snapshot itself, inlined — packs are auditable
  items: ContentItem[];
}

interface ContentItem {
  platform: "instagram" | "x" | "reddit" | "linkedin" | "shorts";
  template: TemplateId;       // e.g. "ig-carousel"
  cut: "dark" | "paper";
  caption: string;
  hashtags: string[];
  altText: string;            // required — export fails without it
  body?: string;              // Reddit markdown body
  slides: Slide[];
  plate?: { assetPath: string; prompt: string; model: string } | null;
}

interface Slide {
  index: number;
  kicker?: string;            // mono label, e.g. "02 — WHAT IT SAYS"
  headline: string;
  body?: string;
  quote?: string;             // verbatim clause text
  score?: number;             // renders the dial; drives band colour
  factIds: string[];          // every number on this slide, traced to a fact
}
```

Facts are **inlined into the pack**, not referenced by id alone. A pack opened
six months later still shows what the numbers meant when it was drafted.

### 4.1 Storage — one studio, two environments

The studio must work **on the deployed site and in a local browser**, so a pack
cannot simply be a file: Vercel's filesystem is read-only at runtime. Packs go
behind a `StudioStore` interface with two implementations, selected exactly the
way `getDb()` picks its backend (`isSupabaseConfigured() && hasServiceRole()`):

| | `SupabaseStudioStore` | `FileStudioStore` |
| --- | --- | --- |
| When | Supabase configured (deployed **and** local with real env) | mock-db mode / no service role |
| Packs | `content_packs` table, `pack jsonb` | `content/packs/<slug>.json` |
| Plates | `studio-assets` private storage bucket | `content/packs/<slug>/assets/*.png` |

```ts
interface StudioStore {
  listPacks(): Promise<PackSummary[]>;
  getPack(slug: string): Promise<ContentPack | null>;
  savePack(pack: ContentPack): Promise<void>;
  deletePack(slug: string): Promise<void>;
  putAsset(slug: string, name: string, bytes: Uint8Array): Promise<string>;
  readAsset(slug: string, name: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
}
```

Both stores expose plates through one app route,
`/studio/asset/[slug]/[name]`, superadmin-gated, so the canvas loads a plate the
same way in both environments and no signed-URL handling reaches the renderer.

Because a local dev server with the real Supabase env selects the Supabase store,
**packs drafted locally appear on the deployed studio and vice versa** — one
library, two front doors. The CLI uses the same selection rule.

## 5. Grounding — enforced, not requested

Prompt instructions alone do not stop a model writing "73% of apps". Three
layers:

**1. The fact layer.** `facts.ts` builds a `FactPack` from the existing
`Database` interface — `countSiteEntries()`, `listSiteEntryPage()`,
`listAllScans()`, `getScanById()`:

| Fact kind | Source |
| --- | --- |
| `registry.total` | `countSiteEntries()` |
| `scans.total`, `scans.recent` | `listAllScans()` |
| `score.distribution` (low/medium/high counts) | `listAllScans()` + `riskLevelFromScore` |
| `score.average`, `score.median` | `listAllScans()` |
| `site.worst[n]`, `site.best[n]` | `listAllScans()` grouped by domain |
| `scan.findings[domain]` | `getScanById()` → `findings_json` |
| `finding.quote` | verbatim `quote` field of a finding |

Each is `{ id, kind, label, value, unit, sourceRef }` where `sourceRef` names the
scan id or query that produced it.

**2. The prompt** receives only the fact pack, and must attach `factIds` to any
slide or caption carrying a number.

**3. The validator** (`validate.ts`) tokenises every number out of the drafted
copy and fails the draft if a token is not a fact value — allowing a small
whitelist: four-digit years, the `0–100` scale bounds, band edges `33`/`34`/`66`/`67`,
and slide numbering. A failed draft gets **one** automatic retry with the
offending sentence quoted back; a second failure surfaces in the UI as a blocking
error naming the ungrounded number. It is never silently dropped.

In the editor each number shows its source beneath the field, so you can see
where `82` came from before publishing a post that names a real company.

## 6. Copy generation

`copy.ts` calls the shared `requestChatJson` with `resolveAiConfig()` — the same
admin-settings → env → mock resolution order, the same primary→fallback model
chain, the same timeout and `notifyAiFallback()`. Literally the same function, so
"same method as the website" holds by construction rather than by convention.

The system prompt encodes `BRAND-GUIDELINES.md` §7 as rules, not vibes:

- short sentences, concrete nouns, the finding then the consequence
- never state a clause is illegal; never characterise a company beyond quoting
  its own document; never promise legal advice
- no emoji-shouting, no "SHOCKING", no buzzwords
- one red word per card
- Arabic is written, not translated; the wordmark stays Latin
- per-platform voice: Reddit gets a plain long body with no marketing cadence,
  because an Instagram caption pasted into a subreddit reads as an advert and
  gets removed

Output is a strict JSON object matching `ContentItem[]`, validated before it is
allowed to become a pack — an unusable reply is a failed request and triggers the
fallback model, exactly as in the analyzer.

## 7. Image generation

### 7.1 Provider configuration — through the UI, like the scan provider

A **second, independent provider** (a different service from the chat model, not
just a different model on the same one), stored on the same single
`admin_settings` row.

`supabase/migrations/0007_content_studio.sql` (image provider columns, plus the
`content_packs` table and `studio-assets` bucket from §4.1):

```sql
alter table public.admin_settings
  add column if not exists image_api_base_url text,
  add column if not exists image_api_model_name text,
  add column if not exists image_encrypted_api_key text,
  add column if not exists image_iv text,
  add column if not exists image_auth_tag text;
```

- `AdminSettingsRow` / `AdminSettingsInput` gain the five optional fields; the
  mock and Supabase adapters both implement them.
- A **separate** server action `saveImageSettings` mirrors `saveAiSettings`:
  superadmin-gated, key encrypted with `encryptSecret` before it touches the
  database, key rotated only when a new one is actually typed, and a redirect to
  `?error=encryption` when `ENCRYPTION_SECRET_KEY` is unset. Separate action so
  saving one provider can never clear the other.
- `AdminSettingsPublic` gains `image_api_base_url`, `image_api_model_name`,
  `has_image_api_key` — **the key itself is never returned to the client**, the
  same as today.
- The form lives in a second card on `/admin` beside the AI provider card, with
  the same three inputs: base URL, model name, API key (`type="password"`,
  placeholder `•••• stored`).
- `resolveImageConfig()` mirrors `resolveAiConfig()`, minus the env branch:
  decrypted admin settings, then **null → the studio simply renders without a
  plate**. No image provider is a degraded feature, never an error. There is
  deliberately no `IMAGE_API_*` env fallback — this provider is configured
  through the UI only, so there is exactly one place it can come from.

`generateImage()` POSTs to `${baseUrl}/images/generations` with
`{ model, prompt, size, n: 1, response_format: "b64_json" }`, Bearer auth and
`AbortSignal.timeout` — the same shape as the chat call, so any
OpenAI-compatible image endpoint works. The base64 result is written to
`content/packs/<slug>/assets/<template>-<n>.png` and referenced from the pack.

### 7.2 What a plate is allowed to be

A plate is an **atmosphere layer**, never the message. Rules enforced by the
renderer, not left to the prompt:

- plates only appear in template regions declared `plateAllowed` — never behind
  the score dial, never behind a verbatim quote
- every plate is drawn through a duotone map to Ink plus one existing accent and
  capped at 55% opacity under an ink scrim, so a generated image can never
  introduce a fourth chroma
- plates carry **no text and no logo**: the wordmark, the mark and every string
  are drawn in canvas from tokens afterwards, so they stay pixel-exact

### 7.3 Image system prompts

`prompts/image.ts` exports a shared preamble, a shared negative clause, and a
named direction library. The preamble:

> Editorial art direction for a legal-transparency product. Cinematic,
> restrained, expensive, documentary. Single subject, generous negative space,
> one clear focal point. Muted palette of near-black ink and off-white paper with
> at most one desaturated accent. Fine film grain or halftone print texture.
> Composed to sit behind text, so the frame must have a large calm area.

The negative clause, appended to every direction:

> No text, no letters, no numbers, no words, no captions, no watermarks, no
> logos, no UI, no charts. No people's faces, no stock-photo office scenes, no
> robots or androids, no glowing brains, no neural-network meshes, no sparkles,
> no gavels, scales, columns or wax seals, no sirens, skulls or hazard tape. No
> purple-blue AI gradient, no neon, no lens flare, no HDR, no 3D render look.

Directions (the studio offers these as a picker, one per item):

| Id | Prompt core |
| --- | --- |
| `document-macro` | Extreme macro of dense printed legal paper at a shallow angle, one line falling into sharp focus, everything else soft |
| `fine-print-wall` | A wall of tiny justified type receding into darkness, lit from one side |
| `paper-texture` | Flat overhead of aged off-white paper, visible fibre, a single fold shadow |
| `screen-glow` | Off-centre macro of a dark monitor at grazing angle, faint subpixel structure, one soft highlight |
| `terms-scroll` | A long paper scroll unrolling out of frame in low key light |
| `architecture-dusk` | Severe concrete institutional façade at blue hour, hard geometry, empty |
| `signature-line` | Macro of a blank dotted signature line on heavy stock, pen out of frame |
| `checkbox-macro` | Macro of a single unticked checkbox printed on paper, dust visible |
| `halftone-sky` | Coarse halftone print of an overcast sky, visible dot rosette |
| `redaction` | Rows of printed text with several passages blacked out, matte ink on paper |

Each entry is composed as `preamble + direction + cut hint + negative`, where the
cut hint is "near-black ground, low key" for dark items and "off-white ground,
high key" for paper items — so the plate matches the panel it lands in. The
resolved prompt is stored on the pack next to the asset: every image is
reproducible and auditable.

## 8. Renderer

Each template is a pure function `draw(ctx, spec, tokens)` against a
`CanvasRenderingContext2D`. The same function drives the live preview, the single
export and the batch export — the discipline the comment in
`src/lib/share-image.tsx` already states: one renderer, two callers, so the two
can never drift.

**Canvas 2D rather than `next/og`/Satori** because Satori cannot read the CSS
custom properties the whole token system is built on, needs Edge runtime to work
at all on Windows, and the vendored `og-noto-sans.ttf` has **no Arabic
coverage** — while Canvas 2D uses the page's already-loaded Geist, Geist Mono and
IBM Plex Sans Arabic and shapes Arabic correctly. Arabic support is a hard
requirement, so this is not a close call.

`tokens.ts` holds the hex palette and the type ramp, mirrored from
`globals.css` and identical to `brand/colors/palette.json`. A vitest assertion
compares the two files so they cannot silently diverge.

### Templates

| Template id | Size | Cuts | Notes |
| --- | --- | --- | --- |
| `ig-post` | 1080×1080 | dark · paper | statement or single fact |
| `ig-portrait` | 1080×1350 | dark · paper | more feed height |
| `ig-carousel` | 1080×1350 | alternating | cover · body ×n · cta, 3–10 slides |
| `ig-story` | 1080×1920 | dark | safe area 260/1660 respected |
| `x-card` | 1600×900 | dark · paper | |
| `x-thread-card` | 1600×900 | alternating | numbered `01/07` in mono |
| `reddit-image` | 1200×630 | paper | one restrained image + markdown body |
| `li-doc` | 1200×627 | paper | document-post slides |
| `short-cover` | 1080×1920 | dark | hook frame for Shorts/TikTok |
| `score-card` | 1080×1080 | dark | ported from the SVG template |
| `statement` | 1080×1080 | paper | ported from the SVG template |

The two existing `brand/social/` squares are ported to draw functions so
everything exports through one path. The remaining brand SVGs (OG, X header,
LinkedIn banner, avatar) stay as hand-edited templates — they are set once a year,
not generated.

Score rendering reuses the fixed bands from `src/lib/types.ts`
(`riskLevelFromScore`) rather than restating them, and the dial arc is computed,
not hand-typed — the triple-edit trap documented in `brand/social/README.md`
disappears.

### The one tradeoff: headless pixels

Pure canvas draw functions need a canvas, and no native canvas package is
installed. So the CLI is headless for everything except pixels: it produces the
pack, copy, hashtags, Reddit markdown, alt text, slide specs and image plates,
then batch export is a single browser pass over `/studio/export?pack=<slug>&auto=1`
which renders every slide and downloads a zip. Adding `@napi-rs/canvas` later
makes the identical draw functions run in Node with no other change. Better one
renderer plus a browser step than two renderers that drift.

## 9. The studio UI

`src/app/(app)/studio/page.tsx` — `dynamic = "force-dynamic"` with the same
server-side gate as `src/app/(app)/admin/page.tsx`: `getSession()`, redirect when
absent, then `user.role !== "superadmin"` → redirect. Gated on the server, never
by hiding a nav link.

Three columns:

1. **Brief** — the prompt box, locale, platform checkboxes, template and cut
   pickers, a fact picker showing live values from the database, and an image
   direction picker (disabled with an explanatory line when no image provider is
   configured).
2. **Preview** — a `<canvas>` at true aspect with a slide filmstrip, cut toggle,
   and a regenerate-plate button.
3. **Copy** — editable headline / body / caption / hashtags / alt text, each with
   its own regenerate, and the fact source line under any field with a number.

Actions: Generate · Save pack · Export slide · Export all (zip) · Open pack.
A pack list sits above the brief so a pack drafted by the Claude skill is one
click away.

## 10. The Claude skill

`.claude/skills/itsflag-content/SKILL.md`, with `references/voice.md`,
`references/platforms.md`, `references/facts.md` and
`references/image-directions.md` so the skill body stays short.

Default flow: brief → pull facts → draft pack → validate → write
`content/packs/<date>-<slug>.json` → report what was produced and point at
`/studio`.

Sub-commands:

- `calendar <n>` — n days of posts, alternating dark and paper cuts per the feed
  rhythm rule, no two consecutive posts on the same template
- `from-scan <domain>` — turn one real scan into a score card plus a findings
  carousel, quoting the clauses verbatim
- `translate <slug>` — an Arabic variant, written rather than machine-translated
- `lint <slug>` — run the brand linter over an existing pack

## 11. Brand linter — blocking

`validate.ts`, run before any export; export is disabled while anything is red:

| Check | Rule |
| --- | --- |
| Red discipline | red only as the mark or a high-severity finding — never a button, link or emphasis |
| One accent | a single composition never stacks teal, amber and red |
| Text fit | `measureText` per box; an overflowing headline **fails** rather than shipping clipped |
| Alt text | required on every item |
| Hashtags | per-platform caps; none on LinkedIn body copy |
| RTL | Arabic runs use `direction: rtl` and the correct anchor |
| Radius | 8 controls · 10 surfaces · pill chips, from tokens only |
| Grounding | every number traced to a fact |
| Legal voice | rejects "illegal", "criminal", "scam" and equivalents applied to a named company |

## 12. Security

- The image API key follows the existing key exactly: **AES-256-GCM encrypted
  before it reaches the database**, refused when `ENCRYPTION_SECRET_KEY` is
  unset, never returned to the client, never logged, never written to a pack.
  Packs record the *model name*, not the key.
- Both new server actions call `requireSuperadmin()` first; both routes are gated
  server-side.
- `content/packs/` is gitignored except a `.gitkeep` — drafts can quote customer
  documents and generated assets are large binaries.
- Generated plates are written under `content/packs/`, never into `public/`, so
  nothing becomes publicly served by accident.
- Image provider responses are treated as untrusted bytes: decoded, size-capped,
  and verified as PNG/JPEG before being written.

## 13. Testing (vitest)

The parts that can lie:

- `facts.ts` against mock database rows — distribution, average, worst/best
- `validate.ts` — **must reject a fabricated statistic**, must accept a year, a
  band edge and a slide number
- pack schema — round-trip, and rejection of a malformed model reply
- linter — one red-violation and one overflow case per template
- `tokens.ts` vs `brand/colors/palette.json` — equality assertion
- template text-fit at the longest realistic string in **both** locales
- `resolveImageConfig()` — settings win, null when unset, and no throw when
  `ENCRYPTION_SECRET_KEY` is missing

## 14. Rollout

1. Extract `requestChatJson` (no behaviour change) — verify the analyzer still passes.
2. Migration 0007 + admin settings plumbing + the image provider card on `/admin`.
3. Tokens, pack schema, `StudioStore` (both backends), facts, validator — with
   tests, before any UI.
4. Renderer + templates, previewed through `/studio` as they land.
5. Copy generation, then image generation.
6. The Claude skill and the CLI last, once the pack format has stopped moving.

Steps 1–2 are independently shippable and touch the existing product; steps 3–6
are additive.

