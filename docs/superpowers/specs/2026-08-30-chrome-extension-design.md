# RedFlag Chrome Extension — Design

**Date:** 2026-08-30
**Status:** Draft for review

## Purpose

Bring RedFlag's TOS-scanning to the browser as a Manifest V3 Chrome extension.
The user signs into itsflag.com once; the extension reuses that session to call
the existing `POST /api/analyze` engine. It surfaces a site's "red flag" risk
score at the moment the user opens a site or is about to agree to a site's
Terms of Service, with behavior that differs by plan and a global auto/manual
override.

Non-goals for v1: Firefox support, an in-extension login flow, offline scanning,
or changing the scan engine itself.

## Behavior

A global **Auto ⇄ Manual** toggle (in the popup) overrides plan behavior.

### Manual mode (either plan)
No prompts, no auto-scanning. The user clicks the toolbar icon and presses
**Scan** to scan the current tab. This is the safe default on first install.

### Auto mode — Free plan
- **Opening any site:** the extension prompts (native Chrome notification with
  "Scan this site?" + Scan/Dismiss). On "Scan", it copies the active tab URL and
  scans it.
- **Signup detected:** same prompt, worded "Scan before you agree to the Terms?".

### Auto mode — Pro plan
- **Opening any site:** auto-scans the active tab URL, updates the badge, and
  shows the result in a notification.
- **Signup detected:** auto-scans and shows the result before the user agrees.

### Prompt mechanism
An extension cannot reliably force its own popup open, so the free-plan "ask me"
prompt is a **native Chrome notification** with Scan/Dismiss buttons. Results
live on the toolbar badge and in the popup. (Alternative considered: injecting
an on-page prompt bubble — rejected for v1 to avoid touching page DOM/CSP.)

## Components

- **background service worker** (`background.js`) — owns plan state, auto/manual
  mode, the per-domain cache, notification handling, and all `/api/analyze`
  calls. Listens for `tabs.onUpdated` / `tabs.onActivated` and messages from the
  content script.
- **content script** (`content.js`) — injected on all pages; detects
  signup/registration forms and TOS-agreement checkboxes; posts a
  `signup-detected` message to the background. Fires once per page, debounced.
- **popup** (`popup.html` / `popup.css` / `popup.js`) — vanilla, styled to match
  the RedFlag brand. Shows: current-site result (score + top findings), the
  auto/manual toggle, plan status + credits, and a **Scan** button.
- **toolbar badge** — colored risk score on the action icon (green/amber/red)
  driven by `chrome.action.setBadgeText` / `setBadgeBackgroundColor`.

## Auth (reuse site cookie)

The service worker calls `https://itsflag.com/api/analyze` with
`credentials: "include"`. With `host_permissions` for the domain, Chrome
attaches the Supabase session cookie and bypasses CORS for background fetches —
no backend CORS or endpoint changes in the happy path.

**Risk / Step 1 spike:** Supabase's auth cookie is `SameSite=Lax`. Extension
cross-site POSTs may not send Lax cookies on some Chrome versions. Before
building the rest, verify a real scan succeeds end-to-end. **Fallback if it
fails:** read the token via `chrome.cookies.get` and extend `/api/analyze` to
also accept an `Authorization: Bearer <access_token>` header validated against
Supabase. Decision is recorded before further work proceeds.

### New backend endpoint
`GET /api/me` (nodejs, force-dynamic) returning `{ isPro, unlimited, creditsLeft, email }`
so the extension can decide auto vs prompt and show plan status. Reuses
`getSession()` + `isUnlimited()`. Returns 401 when unauthenticated.

## Scan target & caching

The active tab's URL is sent as `url` to `/api/analyze`; the existing discovery
engine finds the TOS from there (identical to the website search bar). The
extension consumes the NDJSON response, ignoring `fallback`, acting on the
terminal `result` / `error` line.

**Caching:** results are cached per registrable domain for 24h in
`chrome.storage.local` (`{ domain: { scanId, score, findings, ts } }`).
Revisiting a cached domain shows the stored result instantly; auto mode does not
re-scan within the TTL. The manual **Scan** button always forces a fresh scan.

## Signup detection heuristic (v1)

Content script flags "signup" when it observes either:
- a password `<input>` alongside an email/username field, or
- a checkbox whose nearby text matches `agree | terms | privacy | tos` (English
  + Arabic, matching the app's supported locales).

Debounced; fires at most once per page load. Tolerant of false positives — worst
case is one extra dismissible prompt.

## Where it lives / build

New top-level `extension/` folder. **Zero-build vanilla MV3** (plain
HTML/CSS/JS + `manifest.json`), loadable unpacked via `chrome://extensions`. No
coupling to the Next build.

```
extension/
  manifest.json
  background.js
  content.js
  popup.html
  popup.css
  popup.js
  lib/
    api.js        # /api/analyze + /api/me clients, NDJSON parsing
    cache.js      # per-domain 24h cache over chrome.storage
    state.js      # auto/manual mode + plan, persisted
  icons/          # 16/48/128 + badge base
  README.md       # load-unpacked + config instructions
```

### manifest.json (shape)
- `manifest_version: 3`
- `permissions`: `storage`, `notifications`, `tabs`, `cookies`, `activeTab`
- `host_permissions`: `https://itsflag.com/*` (plus a configurable dev origin)
- `background.service_worker: background.js`
- `action.default_popup: popup.html`
- `content_scripts`: `content.js` on `<all_urls>`, `run_at: document_idle`

## Error handling

- **Unauthenticated (401):** popup shows "Sign in on itsflag.com" with a link;
  no prompts fire.
- **No credits (free cache miss → `noCredits`):** popup shows the limit + an
  upgrade link; badge cleared.
- **Scan error / network:** badge shows a neutral "?"; popup shows a retry
  button. Errors never spam notifications.
- **Non-http(s) tabs** (chrome://, extension pages): skipped entirely.

## Testing

- **Auth spike:** manual — confirm a real scan from the loaded extension.
- **Unit (vitest, colocated in `extension/lib/*.test.js`):** cache TTL/eviction,
  NDJSON line parsing (fallback + result + error), signup heuristic against
  saved HTML fixtures, mode/plan state transitions.
- **Manual E2E checklist:** load unpacked → free auto (prompt on open), pro auto
  (silent scan + badge), manual mode (button only), signup page prompt, cached
  revisit, logged-out state.

## Security notes

- The extension sends the user's own session only to itsflag.com; no third-party
  endpoints. Host permission is scoped to the one domain.
- `/api/me` exposes only plan/credit facts already visible in the app UI.
- Content script reads DOM structure for the heuristic; it does not read field
  values or transmit page content.

## Open decisions (resolved)

- Auth: reuse site cookie (spike-gated, bearer fallback). ✅
- Signup ambition: detect signup pages. ✅
- Browsers: Chrome (MV3) only. ✅
- Result UI: popup + toolbar badge, no in-page overlay. ✅
- Re-scan: cache per domain 24h. ✅
- Prompt mechanism: native Chrome notification. ✅
