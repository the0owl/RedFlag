# ItsFlag Scanner v2 — Design

**Date:** 2026-08-19
**Status:** Approved in chat; implementing.

## Problem

Live scanning has four product defects:

1. **Discovery fails** for JS-rendered / bot-guarded sites (e.g. `tiktok.com`). The
   current discovery does a plain server `fetch()` + Cheerio over *static* HTML, which
   for TikTok contains none of the footer legal links → `noDocsFound`.
2. **Nondeterministic results** — the same site yields different toxicity scores
   (observed 72 / 85 / 74). Two causes: `temperature: 0.2` sampling, and discovery
   picking a different `candidates[0]` per run (sometimes a *different document*).
3. **No at-a-glance overview** — results show a prose summary + full cards, but no
   quick risk digest (counts + one line per risk) for users who won't read everything.
4. **No caching / version awareness** — every scan re-runs the AI; there's no way to
   reuse a prior result, and no way to know whether a site's TOS changed since.

## Decisions (from user)

| Area | Decision |
|------|----------|
| Discovery | **Jina-rendered, no headless browser.** Layered ladder; Jina renders JS to expose links. |
| Accuracy | **Multi-pass consensus.** 3 parallel AI passes, median score, majority-vote findings. |
| Cache reuse | **Shared across users, free on cache hit.** Fresh AI analysis costs 1 credit. |
| Freshness | **Parse "Last updated / Effective" date**, with a **content-hash fallback** when no date parses. |

## 1. Discovery ladder (`discovery.ts`, `extract.ts`)

Stop at first success; rank deterministically:

1. **Direct** — input already `looksLikeLegalDoc` → use as-is.
2. **Common-path probe** — parallel GET of `/terms`, `/terms-of-service`, `/terms-of-use`,
   `/tos`, `/legal`, `/legal/terms`, `/privacy`, `/privacy-policy`, `/policies`, `/cookie-policy`;
   keep 200s whose final URL `looksLikeLegalDoc`.
3. **Jina-rendered links** — fetch homepage *through Jina* with link-gathering, parse the
   returned links, score by legal keywords. **This is what catches TikTok.**
4. **Static Cheerio** — existing logic, cheap last resort.

Ranking uses a **total-order sort** (score desc, then URL asc) so the same site always
resolves to the same `canonical_url`. `canonical_url` = normalized winner; it is the cache key.

## 2. Consensus analysis (`ai.ts`, `schema.ts`, `types.ts`)

- **Category taxonomy** (fixed enum) so findings can be voted across passes:
  `data-sharing`, `billing`, `arbitration`, `class-action-waiver`, `content-license`,
  `liability`, `terms-changes`, `data-retention`, `tracking`, `other`.
  Stored as a `categoryKey`; the human label is localized in the UI dictionary.
- **3 passes in parallel** at `temperature: 0` (parallel ⇒ ~1× wall-clock, 3× tokens).
- **Aggregate**:
  - `toxicity_score` = **median** of the passes' scores.
  - findings = group by `categoryKey`; keep a category present in **≥2 of 3** passes
    (majority vote — drops one-off hallucinations); representative = highest-severity
    instance, richest description/quote. Summary from the median-score pass.
- Runs **only on a fresh scan** (cache miss / changed TOS). Cache hits never call the AI.
- If only 1 pass succeeds, use it (degraded but functional); if 0 succeed → `aiUnavailable`.

## 3. Versioning + cache (`versioning.ts` new, `engine.ts`, DB, migration)

**Schema — `supabase/migrations/0002_scan_versioning.sql`:**
```sql
alter table public.scans add column if not exists canonical_url  text;
alter table public.scans add column if not exists content_hash   text;
alter table public.scans add column if not exists effective_date date;
create index if not exists scans_canonical_lang_idx
  on public.scans (canonical_url, language, created_at desc);
```
All nullable → existing rows and mock stay valid.

**Date parsing** — case-insensitive, label-aware (EN + AR):
- Labels: `effective`, `effective date`, `effective from`, `last updated`, `last revised`,
  `last modified`, `updated`, `revised`; AR: `آخر تحديث`, `آخر تع�​ديل`, `تاريخ السريان`, `يسري اعتبارًا`.
- Formats: `Month D, YYYY` (`July 30, 2026`), `D Month YYYY` (`1 January 2025`),
  `Month YYYY`, ISO `YYYY-MM-DD`, `D/M/YYYY`, `MM/DD/YYYY`. Prefer a date adjacent to a label;
  else the first plausible date in the first ~2000 chars. Return a normalized `YYYY-MM-DD` or null.
- **Content hash** = SHA-256 (Node `crypto`) of normalized text (collapse whitespace, lowercase).

**Freshness rule** given a cached row + freshly-fetched current doc:
- both dates present & equal → **unchanged** → reuse cached (no AI, no credit).
- current date newer / differs → **changed** → re-analyze.
- date missing/unparseable in either → **fall back to hash**: equal hash ⇒ unchanged.
- no cached row → fresh analysis.

**Engine flow:**
```
normalizeUrl → discover() → canonical_url        (deterministic)
findCachedAnalysis(canonical_url, language)       (shared, latest)
fetchReadable(canonical_url)                       (always — to verify freshness)
parse effective_date + content_hash
  unchanged → reuse cached result (no AI, no credit)
  changed   → analyzeConsensus() ×3 ∥ → aggregate  (1 credit)
createScan(row incl. canonical_url, content_hash, effective_date)   (always → per-user history)
```
Manual-text path skips discovery/cache (no URL) and analyzes directly (consensus).

**Distinct error codes + logging** (closes the earlier observability gap):
`readerFailed` (fetch/extract), `aiUnavailable` (all passes failed), plus existing
`invalidUrl` / `noDocsFound`. `console.error` the underlying cause server-side.

## 4. Results overview (`results-view.tsx`, `risk-overview.tsx` new, dictionaries)

New **Overview card** under the score dial:
- Severity tally: High / Medium / Low counts as colored chips (reuse `--risk-*` tokens).
- Compact one-line-per-risk list: severity dot + localized category + title, each row
  anchors/scrolls to its full card below.
Pure UI — reads existing `findings[]`, no API/schema change. Detail cards remain.

## DB contract (`db/index.ts`, `supabase.ts`, `mock.ts`)

Add `findCachedAnalysis(canonicalUrl, language): Promise<Scan | null>` → latest matching row.
`NewScanInput` + `rowToScan` gain the three new fields (optional).

## Testing

Vitest for the pure, high-risk logic:
- `versioning`: every listed date format + label, AR labels, missing-date→null, hash stability.
- `discovery`: ranking is deterministic + total-ordered; keyword scoring.
- `ai` aggregation: median score; ≥2/3 majority vote; single-pass degrade.
Integration (engine cache hit/miss, UI) verified in the browser (mock + live).

## Mock parity

Mock DB implements `findCachedAnalysis` (in-memory). Mock analysis path keeps working
(no AI); `samples.ts` findings get a `categoryKey` so the overview renders in mock mode too.

## Risks

- Date parsing is inherently fragile → mitigated by the hash fallback (never blind).
- Majority vote can drop a rare true finding (precision over recall) — intended for a trust product.
- Jina link-gathering shape may vary → parse defensively (links list *or* markdown anchors).
- 3× token cost on fresh scans → bounded by caching; cache hits are free.
