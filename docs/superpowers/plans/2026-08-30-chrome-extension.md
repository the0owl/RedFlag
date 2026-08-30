# RedFlag Chrome Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a Manifest V3 Chrome extension that reuses RedFlag's `/api/analyze` engine to scan the site the user is on (or signing up to), with plan-aware auto/manual behavior.

**Architecture:** A zero-build vanilla MV3 extension in a new top-level `extension/` folder. A background service worker owns plan state, an auto/manual toggle, a per-domain 24h cache, and all API calls; it reuses the user's itsflag.com session cookie. A content script detects signup/TOS-agreement moments. A popup renders results and hosts the toggle + manual Scan button. One new backend endpoint, `GET /api/me`, exposes plan/credits.

**Tech Stack:** Manifest V3, vanilla ES modules (HTML/CSS/JS), Chrome extension APIs (`storage`, `notifications`, `tabs`, `cookies`, `action`), Next.js 14 route handler for `/api/me`, vitest + jsdom for unit tests.

**Spec:** `docs/superpowers/specs/2026-08-30-chrome-extension-design.md`

## Global Constraints

- Manifest V3 only; target Chrome (works on Edge/Brave). No Firefox build.
- Extension code is dependency-free vanilla JS as ES modules — no bundler, no framework, loadable unpacked.
- The extension talks ONLY to the RedFlag origin. Default base URL `https://itsflag.com`; a dev override reads `http://localhost:3000`. Never contact third-party origins.
- Auth reuses the Supabase session cookie via `credentials: "include"` + `host_permissions`. The bearer-token fallback (Task 3) is used ONLY if the spike proves cookies don't ride along.
- `/api/analyze` request/response is fixed: request `{ url, tos_url?, manual_text?, language }`; response is NDJSON lines, optional `{type:"fallback"}` then exactly one `{type:"result", scanId, baseUrl, scannedUrl, result, creditsLeft, unlimited, fromCache}` or `{type:"error", error}`. `result` is `AnalysisResult { toxicity_score:0-100, summary, findings:[{category,title,description,severity:"low"|"medium"|"high",quote?}] }`.
- Extension unit tests live in `extension/**/*.test.js` and run via `npx vitest run --config extension/vitest.config.mts`. Do NOT change the root `vitest.config.mts`.
- Non-http(s) tabs (`chrome://`, extension pages, `about:`) are skipped everywhere.

---

## File Structure

**Backend (existing Next app):**
- `src/app/api/me/route.ts` — new `GET` handler returning plan/credits.
- `src/lib/auth/me.ts` — pure `meResponseFor(session)` shaping helper.
- `src/lib/auth/me.test.ts` — unit test for the helper.

**Extension (new `extension/` folder):**
- `manifest.json` — MV3 manifest.
- `config.js` — exports `BASE_URL` + `apiUrl(path)`.
- `lib/cache.js` — per-domain 24h result cache over `chrome.storage.local`.
- `lib/api.js` — `fetchMe()` and `scan()` (NDJSON streaming) clients + `parseNdjsonLines`.
- `lib/signup.js` — `detectSignup(document)` DOM heuristic.
- `lib/state.js` — `decideAction({ mode, isPro, cached })` policy + mode/plan persistence helpers.
- `background.js` — service worker wiring tabs events → state → cache → api → badge/notifications.
- `content.js` — runs `detectSignup`, messages background.
- `popup.html` / `popup.css` / `popup.js` — result view, auto/manual toggle, Scan button, plan status.
- `icons/` — 16/48/128 PNGs.
- `vitest.config.mts` — jsdom env, includes `extension/**/*.test.js`.
- `lib/*.test.js` — colocated unit tests.
- `README.md` — load-unpacked + dev-origin instructions.

Dependency ordering: Task 1 (backend `/api/me`) and Task 2 (scaffold) are independent. Task 3 (spike) needs Task 2. Tasks 4–7 (pure libs) are independent of each other and of the spike. Tasks 8–10 (wiring) consume Tasks 1,4,5,6,7.

---

## Task 1: `GET /api/me` endpoint

**Files:**
- Create: `src/lib/auth/me.ts`
- Create: `src/lib/auth/me.test.ts`
- Create: `src/app/api/me/route.ts`

**Interfaces:**
- Consumes: `AppUser` (`src/lib/types.ts`), `isUnlimited` (`src/lib/auth/roles.ts`), `getSession` (`src/lib/auth/session.ts`).
- Produces: `meResponseFor(user: AppUser): { email: string; isPro: boolean; unlimited: boolean; creditsLeft: number | null }` and `GET /api/me` returning that JSON (200) or `{ error: "unauthenticated" }` (401).

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/auth/me.test.ts
import { describe, it, expect } from "vitest";
import { meResponseFor } from "./me";
import type { AppUser } from "@/lib/types";

const base: AppUser = {
  id: "u1", email: "A@B.com", role: "user", scan_credits: 3, is_pro: false,
  username: null, subscription_status: null, cancel_at_period_end: false,
  current_period_end: null, stripe_customer_id: null, stripe_subscription_id: null,
  created_at: "", deleted_at: null,
};

describe("meResponseFor", () => {
  it("reports a free user with remaining credits", () => {
    expect(meResponseFor(base)).toEqual({ email: "A@B.com", isPro: false, unlimited: false, creditsLeft: 3 });
  });
  it("reports pro/unlimited with null credits", () => {
    expect(meResponseFor({ ...base, is_pro: true })).toEqual({ email: "A@B.com", isPro: true, unlimited: true, creditsLeft: null });
  });
  it("treats superadmin as unlimited", () => {
    expect(meResponseFor({ ...base, role: "superadmin" }).unlimited).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/auth/me.test.ts`
Expected: FAIL — `meResponseFor` is not defined / no module `./me`.

- [ ] **Step 3: Implement the helper**

```ts
// src/lib/auth/me.ts
import type { AppUser } from "@/lib/types";
import { isUnlimited } from "@/lib/auth/roles";

export interface MeResponse {
  email: string;
  isPro: boolean;
  unlimited: boolean;
  creditsLeft: number | null; // null when unlimited
}

export function meResponseFor(user: AppUser): MeResponse {
  const unlimited = isUnlimited(user);
  return {
    email: user.email,
    isPro: user.is_pro,
    unlimited,
    creditsLeft: unlimited ? null : user.scan_credits,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/auth/me.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Add the route handler**

```ts
// src/app/api/me/route.ts
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { meResponseFor } from "@/lib/auth/me";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  return NextResponse.json(meResponseFor(session));
}
```

- [ ] **Step 6: Verify the build compiles**

Run: `npm run build`
Expected: build succeeds; `/api/me` appears in the route list.

- [ ] **Step 7: Commit**

```bash
git add src/lib/auth/me.ts src/lib/auth/me.test.ts src/app/api/me/route.ts
git commit -m "feat: add GET /api/me for extension plan status"
```

---

## Task 2: Extension scaffold (loads unpacked)

**Files:**
- Create: `extension/manifest.json`, `extension/config.js`, `extension/popup.html`, `extension/popup.css`, `extension/popup.js`, `extension/background.js`, `extension/content.js`
- Create: `extension/icons/icon16.png`, `icon48.png`, `icon128.png`
- Create: `extension/vitest.config.mts`, `extension/README.md`
- Modify: `package.json` (add `jsdom` devDependency + `test:ext` script)

**Interfaces:**
- Produces: a loadable MV3 extension shell; `config.js` exports `BASE_URL: string` and `apiUrl(path: string): string`.

- [ ] **Step 1: Write `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "RedFlag \u2014 TOS Scanner",
  "version": "0.1.0",
  "description": "Scan the terms of service of sites you visit or sign up to.",
  "permissions": ["storage", "notifications", "tabs", "cookies"],
  "host_permissions": ["https://itsflag.com/*", "http://localhost:3000/*"],
  "background": { "service_worker": "background.js", "type": "module" },
  "action": { "default_popup": "popup.html", "default_title": "RedFlag" },
  "icons": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" },
  "content_scripts": [
    { "matches": ["http://*/*", "https://*/*"], "js": ["content.js"], "run_at": "document_idle" }
  ]
}
```

- [ ] **Step 2: Write `config.js`**

```js
// extension/config.js
// Default to production; flip to the localhost host_permission for dev builds.
export const BASE_URL = "https://itsflag.com";
export function apiUrl(path) {
  return `${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
```

- [ ] **Step 3: Write placeholder `popup.html` / `popup.css` / `popup.js`**

Minimal shell so the extension loads. `popup.html` links `popup.css`, has `<div id="app">RedFlag</div>`, and `<script type="module" src="popup.js"></script>`. `popup.css` sets a 320px width. `popup.js` is an empty module (`export {};`). Real content arrives in Task 10.

- [ ] **Step 4: Write empty `background.js` and `content.js`**

Each is a stub: `background.js` contains `// wired in Task 8` and `content.js` contains `// wired in Task 9`. Both must be valid modules (background is `type: module`).

- [ ] **Step 5: Add icons**

Create three solid-color PNG placeholders (a red square is fine) at 16/48/128 px in `extension/icons/`. Generate with ImageMagick if available:

```bash
for s in 16 48 128; do magick -size ${s}x${s} xc:#E11D48 extension/icons/icon${s}.png; done
```

If `magick` is unavailable, create them any way that yields valid PNGs of the right dimensions.

- [ ] **Step 6: Add extension vitest config + jsdom**

```ts
// extension/vitest.config.mts
import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { environment: "jsdom", include: ["extension/**/*.test.js"] },
});
```

Run: `npm i -D jsdom`
Then add to `package.json` scripts: `"test:ext": "vitest run --config extension/vitest.config.mts"`

- [ ] **Step 7: Write `extension/README.md`**

Document: open `chrome://extensions`, enable Developer mode, "Load unpacked" → select `extension/`. Note the dev-origin switch in `config.js`. Note the extension requires being signed in at itsflag.com.

- [ ] **Step 8: Manual verification**

Load unpacked. Expected: no manifest errors, the RedFlag icon appears, clicking it opens the placeholder popup, and the service worker shows "active" with no console errors.

- [ ] **Step 9: Commit**

```bash
git add extension package.json package-lock.json
git commit -m "feat: scaffold MV3 extension shell"
```

---

## Task 3: Auth spike \u2014 confirm the session cookie rides along

**Files:** none created unless the fallback is needed.

**Interfaces:**
- Produces: a recorded decision (cookie mode vs bearer mode) that Task 4 (`lib/api.js`) depends on. Write the outcome as a one-line note at the top of `extension/lib/api.js` when Task 4 is implemented.

This is a manual feasibility probe, not TDD. Keep any throwaway code out of commits.

- [ ] **Step 1: Sign in** at the RedFlag site (production, or localhost:3000 with `BASE_URL` switched) in the same Chrome profile.

- [ ] **Step 2: Probe from the loaded extension.** Open the service-worker devtools console (chrome://extensions → the extension → "service worker") and run:

```js
const r = await fetch("https://itsflag.com/api/analyze", {
  method: "POST",
  credentials: "include",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ url: "https://example.com", language: "en" }),
});
console.log(r.status, (await r.text()).slice(0, 200));
```

- [ ] **Step 3: Read the result.**
  - **200 + an NDJSON `result`/`error`/`fallback` line** → cookies ride along. **Cookie mode confirmed.** Record it and STOP — Tasks 4+ use `credentials: "include"` with no token handling.
  - **401 `unauthenticated`** → Lax cookie was dropped. Proceed to the fallback steps below (bearer mode).

- [ ] **Step 4 (fallback only): Read the Supabase token via `chrome.cookies`.**

Supabase SSR stores the session in cookies named `sb-<ref>-auth-token` (possibly chunked `.0`, `.1`). Confirm the names in DevTools → Application → Cookies. Reassemble the chunks in order and JSON-parse; the `access_token` is the JWT to forward.

- [ ] **Step 5 (fallback only): Accept a bearer token on the backend.**

In `src/lib/auth/session.ts`, before the cookie path in `getSession()`, check for `Authorization: Bearer <jwt>` on the incoming request and validate it with `supabase.auth.getUser(jwt)`. Extract the header via `headers()` from `next/headers`. Add a focused test in a new `src/lib/auth/session.test.ts` that a valid bearer resolves a user and a missing/invalid one returns null. Gate the whole change so cookie auth is untouched when no header is present.

- [ ] **Step 6: Record the decision.** Note "cookie mode" or "bearer mode" so Task 4 knows whether `scan()`/`fetchMe()` attach an `Authorization` header (read via `chrome.cookies.get`) in addition to `credentials: "include"`.

- [ ] **Step 7 (fallback only): Commit the backend change.**

```bash
git add src/lib/auth/session.ts src/lib/auth/session.test.ts
git commit -m "feat: accept bearer token auth for the extension"
```

---

## Task 4: `lib/cache.js` \u2014 per-domain 24h cache

**Files:**
- Create: `extension/lib/cache.js`, `extension/lib/cache.test.js`

**Interfaces:**
- Produces: `domainOf(url: string): string` (hostname, lowercased, leading `www.` stripped; throws on non-http(s)); `getCached(storage, url, now): Promise<Entry|null>` (null when missing OR older than 24h); `putCached(storage, url, entry, now): Promise<void>`. `storage` is any `{ get(key), set(obj) }` promise API (Task 8 passes `chrome.storage.local`). `Entry = { scanId, score, summary, findings, scannedUrl, ts }`.

- [ ] **Step 1: Write the failing test**

```js
// extension/lib/cache.test.js
import { describe, it, expect } from "vitest";
import { domainOf, getCached, putCached } from "./cache.js";

function fakeStorage() {
  const data = {};
  return {
    data,
    async get(key) { return { [key]: data[key] }; },
    async set(obj) { Object.assign(data, obj); },
  };
}
const entry = { scanId: "s1", score: 42, summary: "x", findings: [], scannedUrl: "u", ts: 1000 };

describe("domainOf", () => {
  it("strips www and lowercases", () => {
    expect(domainOf("https://WWW.Example.com/terms")).toBe("example.com");
  });
  it("throws on non-http(s)", () => {
    expect(() => domainOf("chrome://extensions")).toThrow();
  });
});

describe("cache round-trip", () => {
  it("returns a fresh entry", async () => {
    const s = fakeStorage();
    await putCached(s, "https://example.com/a", entry, 1000);
    expect(await getCached(s, "https://example.com/b", 1000)).toEqual(entry);
  });
  it("expires after 24h", async () => {
    const s = fakeStorage();
    await putCached(s, "https://example.com", entry, 1000);
    const later = 1000 + 24 * 60 * 60 * 1000 + 1;
    expect(await getCached(s, "https://example.com", later)).toBeNull();
  });
  it("misses on unknown domain", async () => {
    const s = fakeStorage();
    expect(await getCached(s, "https://nope.com", 1000)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:ext -- extension/lib/cache.test.js`
Expected: FAIL — no module `./cache.js`.

- [ ] **Step 3: Implement `cache.js`**

```js
// extension/lib/cache.js
export const TTL_MS = 24 * 60 * 60 * 1000;
const KEY_PREFIX = "scan:";

export function domainOf(url) {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`unsupported protocol: ${u.protocol}`);
  }
  return u.hostname.toLowerCase().replace(/^www\./, "");
}

function keyFor(url) {
  return KEY_PREFIX + domainOf(url);
}

export async function getCached(storage, url, now = Date.now()) {
  const key = keyFor(url);
  const got = await storage.get(key);
  const entry = got?.[key];
  if (!entry) return null;
  if (now - entry.ts > TTL_MS) return null;
  return entry;
}

export async function putCached(storage, url, entry, now = Date.now()) {
  const key = keyFor(url);
  await storage.set({ [key]: { ...entry, ts: entry.ts ?? now } });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:ext -- extension/lib/cache.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add extension/lib/cache.js extension/lib/cache.test.js
git commit -m "feat: per-domain 24h scan cache"
```

---

## Task 5: `lib/api.js` \u2014 API clients + NDJSON parsing

**Files:**
- Create: `extension/lib/api.js`, `extension/lib/api.test.js`

**Interfaces:**
- Consumes: `apiUrl` (`config.js`); the Task 3 auth decision (cookie vs bearer). `authInit()` returns the extra `fetch` init (headers/credentials); in cookie mode it is `{ credentials: "include" }`.
- Produces: `parseNdjson(text: string): object[]` (parses complete newline-terminated JSON lines, ignores a trailing partial); `fetchMe(): Promise<MeResponse|null>` (null on 401); `scan({ url, language }, onFallback): Promise<ResultLine>` where `ResultLine` is the `{type:"result",...}` object, throwing `Error(code)` on an `{type:"error"}` line or non-200 pre-scan status.

- [ ] **Step 1: Write the failing test (parser only)**

```js
// extension/lib/api.test.js
import { describe, it, expect } from "vitest";
import { parseNdjson } from "./api.js";

describe("parseNdjson", () => {
  it("parses complete lines", () => {
    const text = JSON.stringify({ type: "fallback" }) + "
" + JSON.stringify({ type: "result", scanId: "s1" }) + "
";
    expect(parseNdjson(text)).toEqual([{ type: "fallback" }, { type: "result", scanId: "s1" }]);
  });
  it("ignores a trailing partial line", () => {
    const text = JSON.stringify({ type: "fallback" }) + "
{\"type\":\"res";
    expect(parseNdjson(text)).toEqual([{ type: "fallback" }]);
  });
  it("returns empty for blank input", () => {
    expect(parseNdjson("")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:ext -- extension/lib/api.test.js`
Expected: FAIL \u2014 no module `./api.js`.

- [ ] **Step 3: Implement `api.js`**

```js
// extension/lib/api.js
// AUTH MODE (from Task 3 spike): "cookie". If "bearer", authInit also attaches
// an Authorization header read from chrome.cookies \u2014 see Task 3 Step 6.
import { apiUrl } from "../config.js";

export function parseNdjson(text) {
  const out = [];
  const parts = text.split("
");
  // Last element is a partial line unless text ended with 
 (then it is "").
  for (let i = 0; i < parts.length - 1; i++) {
    const line = parts[i].trim();
    if (line) out.push(JSON.parse(line));
  }
  return out;
}

function authInit() {
  return { credentials: "include" }; // bearer mode: add { headers: { Authorization: ... } }
}

export async function fetchMe() {
  const res = await fetch(apiUrl("/api/me"), { ...authInit() });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`me ${res.status}`);
  return res.json();
}

export async function scan({ url, language = "en" }, onFallback = () => {}) {
  const res = await fetch(apiUrl("/api/analyze"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, language }),
    ...authInit(),
  });
  if (res.status === 401) throw new Error("unauthenticated");
  if (!res.ok) throw new Error(`analyze ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let seen = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = parseNdjson(buf);
    for (const line of lines.slice(seen)) {
      if (line.type === "fallback") onFallback();
      else if (line.type === "error") throw new Error(line.error || "scanFailed");
      else if (line.type === "result") return line;
    }
    seen = lines.length;
  }
  throw new Error("scanFailed");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:ext -- extension/lib/api.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add extension/lib/api.js extension/lib/api.test.js
git commit -m "feat: extension API clients and NDJSON parser"
```

---

## Task 6: `lib/signup.js` \u2014 signup / TOS-agreement heuristic

**Files:**
- Create: `extension/lib/signup.js`, `extension/lib/signup.test.js`

**Interfaces:**
- Produces: `detectSignup(doc: Document): boolean`. True when the page shows a TOS-agreement checkbox OR a registration form (password + identifier field + sign-up-worded submit). Pure over a DOM \u2014 no globals.

- [ ] **Step 1: Write the failing test**

```js
// extension/lib/signup.test.js
import { describe, it, expect } from "vitest";
import { detectSignup } from "./signup.js";

function docFrom(html) {
  document.body.innerHTML = html;
  return document;
}

describe("detectSignup", () => {
  it("flags a TOS-agreement checkbox", () => {
    expect(detectSignup(docFrom(`<form><input type="checkbox" id="a"><label for="a">I agree to the Terms of Service</label></form>`))).toBe(true);
  });
  it("flags a registration form", () => {
    expect(detectSignup(docFrom(`<form><input type="email"><input type="password"><button>Create account</button></form>`))).toBe(true);
  });
  it("does not flag a plain login form", () => {
    expect(detectSignup(docFrom(`<form><input type="email"><input type="password"><button>Log in</button></form>`))).toBe(false);
  });
  it("does not flag ordinary content", () => {
    expect(detectSignup(docFrom(`<article><p>Hello world</p></article>`))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:ext -- extension/lib/signup.test.js`
Expected: FAIL \u2014 no module `./signup.js`.

- [ ] **Step 3: Implement `signup.js`**

```js
// extension/lib/signup.js
const AGREE_RE = /(agree|consent).{0,40}(terms|privacy|tos)|terms of service|terms & conditions|\u0623\u0648\u0627\u0641\u0642|\u0627\u0644\u0634\u0631\u0648\u0637|\u0627\u0644\u062E\u0635\u0648\u0635\u064A\u0629/i;
const SIGNUP_RE = /(sign\s?up|register|create (an )?account|join|get started|\u0625\u0646\u0634\u0627\u0621|\u062A\u0633\u062C\u064A\u0644)/i;

function checkboxText(cb, doc) {
  let text = "";
  if (cb.id) {
    const lbl = doc.querySelector(`label[for="${cb.id}"]`);
    if (lbl) text += " " + lbl.textContent;
  }
  const wrap = cb.closest("label") || cb.parentElement;
  if (wrap) text += " " + wrap.textContent;
  return text;
}

function hasAgreementCheckbox(doc) {
  const boxes = doc.querySelectorAll('input[type="checkbox"]');
  return Array.from(boxes).some((cb) => AGREE_RE.test(checkboxText(cb, doc)));
}

function hasRegistrationForm(doc) {
  const hasPassword = !!doc.querySelector('input[type="password"]');
  if (!hasPassword) return false;
  const hasIdentifier = !!doc.querySelector('input[type="email"], input[type="text"], input[name*="email" i], input[name*="user" i]');
  if (!hasIdentifier) return false;
  const controls = doc.querySelectorAll('button, input[type="submit"], [role="button"]');
  return Array.from(controls).some((el) => SIGNUP_RE.test(el.textContent || el.value || ""));
}

export function detectSignup(doc) {
  return hasAgreementCheckbox(doc) || hasRegistrationForm(doc);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:ext -- extension/lib/signup.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add extension/lib/signup.js extension/lib/signup.test.js
git commit -m "feat: signup/TOS-agreement page heuristic"
```

---

## Task 7: `lib/state.js` \u2014 mode/plan state + action policy

**Files:**
- Create: `extension/lib/state.js`, `extension/lib/state.test.js`

**Interfaces:**
- Produces: `decideAction({ mode, isPro, cached }): "show-cached" | "scan" | "prompt" | "idle"`; `getMode(storage): Promise<"auto"|"manual">` (default `"manual"`); `setMode(storage, mode): Promise<void>`; `DEFAULT_MODE = "manual"`. `storage` is the `chrome.storage.local`-style `{ get, set }` API.

**Policy:** manual mode never auto-acts (`show-cached` if cached else `idle`). Auto mode: cached \u2192 `show-cached`; else pro \u2192 `scan`; else free \u2192 `prompt`.

- [ ] **Step 1: Write the failing test**

```js
// extension/lib/state.test.js
import { describe, it, expect } from "vitest";
import { decideAction, getMode, setMode, DEFAULT_MODE } from "./state.js";

function fakeStorage(init = {}) {
  const data = { ...init };
  return { async get(k) { return { [k]: data[k] }; }, async set(o) { Object.assign(data, o); } };
}

describe("decideAction", () => {
  it("manual + cached shows cached", () => { expect(decideAction({ mode: "manual", isPro: true, cached: true })).toBe("show-cached"); });
  it("manual + no cache is idle", () => { expect(decideAction({ mode: "manual", isPro: true, cached: false })).toBe("idle"); });
  it("auto + cached shows cached", () => { expect(decideAction({ mode: "auto", isPro: false, cached: true })).toBe("show-cached"); });
  it("auto pro no cache scans", () => { expect(decideAction({ mode: "auto", isPro: true, cached: false })).toBe("scan"); });
  it("auto free no cache prompts", () => { expect(decideAction({ mode: "auto", isPro: false, cached: false })).toBe("prompt"); });
});

describe("mode persistence", () => {
  it("defaults to manual", async () => { expect(await getMode(fakeStorage())).toBe(DEFAULT_MODE); });
  it("round-trips", async () => { const s = fakeStorage(); await setMode(s, "auto"); expect(await getMode(s)).toBe("auto"); });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:ext -- extension/lib/state.test.js`
Expected: FAIL \u2014 no module `./state.js`.

- [ ] **Step 3: Implement `state.js`**

```js
// extension/lib/state.js
export const DEFAULT_MODE = "manual";
const MODE_KEY = "mode";

export function decideAction({ mode, isPro, cached }) {
  if (mode === "manual") return cached ? "show-cached" : "idle";
  if (cached) return "show-cached";
  return isPro ? "scan" : "prompt";
}

export async function getMode(storage) {
  const got = await storage.get(MODE_KEY);
  return got?.[MODE_KEY] === "auto" ? "auto" : DEFAULT_MODE;
}

export async function setMode(storage, mode) {
  await storage.set({ [MODE_KEY]: mode === "auto" ? "auto" : "manual" });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:ext -- extension/lib/state.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add extension/lib/state.js extension/lib/state.test.js
git commit -m "feat: mode/plan state and action policy"
```

---

## Task 8: `background.js` — service worker wiring

**Files:**
- Modify: `extension/background.js` (replace the Task 2 stub)

**Interfaces:**
- Consumes: `getCached`/`putCached`/`domainOf` (cache.js), `scan`/`fetchMe` (api.js), `decideAction`/`getMode` (state.js).
- Produces: runtime message handlers `{ type: "get-view" }` → `{ mode, plan, result }`; `{ type: "set-mode", mode }`; `{ type: "scan-now" }`; and consumes `{ type: "signup-detected" }` from content.js.

This task is wired against live Chrome APIs; verification is the manual checklist in Step 3, not a unit test.

- [ ] **Step 1: Implement `background.js`**

```js
// extension/background.js
import { getCached, putCached, domainOf } from "./lib/cache.js";
import { scan, fetchMe } from "./lib/api.js";
import { decideAction, getMode } from "./lib/state.js";

const storage = chrome.storage.local;
let planCache = { plan: null, ts: 0 };
const PLAN_TTL = 5 * 60 * 1000;

async function getPlan() {
  if (planCache.plan && Date.now() - planCache.ts < PLAN_TTL) return planCache.plan;
  const plan = await fetchMe(); // null when logged out
  planCache = { plan, ts: Date.now() };
  return plan;
}

function scoreColor(score) {
  if (score < 34) return "#16A34A";
  if (score < 67) return "#D97706";
  return "#E11D48";
}

async function setBadge(tabId, score) {
  await chrome.action.setBadgeText({ tabId, text: score == null ? "" : String(score) });
  if (score != null) await chrome.action.setBadgeBackgroundColor({ tabId, color: scoreColor(score) });
}

async function storeView(result) {
  await storage.set({ currentView: result });
}

function isScannable(url) {
  return typeof url === "string" && /^https?:\/\//.test(url);
}

async function runScan(tabId, url, trigger) {
  try {
    const line = await scan({ url, language: "en" }, () => {});
    const entry = {
      scanId: line.scanId, score: line.result.toxicity_score,
      summary: line.result.summary, findings: line.result.findings,
      scannedUrl: line.scannedUrl, ts: Date.now(),
    };
    await putCached(storage, url, entry, entry.ts);
    await setBadge(tabId, entry.score);
    await storeView({ ok: true, ...entry, url });
    notifyResult(entry);
  } catch (err) {
    await setBadge(tabId, null);
    await storeView({ ok: false, error: String(err.message || err), url });
    if (String(err.message).includes("unauthenticated")) return; // no noise when logged out
  }
}

function notifyResult(entry) {
  chrome.notifications.create({
    type: "basic", iconUrl: "icons/icon128.png",
    title: `RedFlag: risk ${entry.score}/100`,
    message: entry.summary?.slice(0, 180) || "Scan complete.",
  });
}

const pendingScan = new Map(); // notificationId -> { tabId, url }
function promptToScan(tabId, url, trigger) {
  const id = `scan-${tabId}-${Date.now()}`;
  pendingScan.set(id, { tabId, url });
  chrome.notifications.create(id, {
    type: "basic", iconUrl: "icons/icon128.png",
    title: trigger === "signup" ? "Scan before you agree?" : "Scan this site?",
    message: trigger === "signup"
      ? "Check this site's Terms before you sign up."
      : new URL(url).hostname,
    buttons: [{ title: "Scan" }, { title: "Dismiss" }],
  });
}

chrome.notifications.onButtonClicked.addListener((id, btn) => {
  const p = pendingScan.get(id);
  if (!p) return;
  pendingScan.delete(id);
  chrome.notifications.clear(id);
  if (btn === 0) runScan(p.tabId, p.url, "manual");
});

async function handleTab(tabId, url, trigger = "open") {
  if (!isScannable(url)) { await setBadge(tabId, null); return; }
  const [mode, plan] = await Promise.all([getMode(storage), getPlan()]);
  const cached = await getCached(storage, url);
  if (cached) { await setBadge(tabId, cached.score); await storeView({ ok: true, ...cached, url }); }
  if (!plan) return; // logged out: badge/cached only, no prompts or scans
  const action = decideAction({ mode, isPro: plan.isPro, cached: !!cached });
  if (action === "scan") await runScan(tabId, url, trigger);
  else if (action === "prompt") promptToScan(tabId, url, trigger);
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete" && tab.active) handleTab(tabId, tab.url, "open");
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId);
  if (tab) handleTab(tabId, tab.url, "open");
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === "signup-detected" && sender.tab?.id) {
      await handleTab(sender.tab.id, sender.tab.url, "signup");
      sendResponse({ ok: true });
    } else if (msg.type === "get-view") {
      const [mode, plan, view] = await Promise.all([
        getMode(storage), getPlan(), storage.get("currentView"),
      ]);
      sendResponse({ mode, plan, result: view?.currentView ?? null });
    } else if (msg.type === "set-mode") {
      const { setMode } = await import("./lib/state.js");
      await setMode(storage, msg.mode);
      sendResponse({ ok: true });
    } else if (msg.type === "scan-now") {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && isScannable(tab.url)) { await runScan(tab.id, tab.url, "manual"); sendResponse({ ok: true }); }
      else sendResponse({ ok: false, error: "unsupported tab" });
    }
  })();
  return true; // async sendResponse
});
```

- [ ] **Step 2: Reload the extension** at `chrome://extensions` and open the service-worker console; confirm no load errors.

- [ ] **Step 3: Manual verification checklist**
  - Logged out: opening a site sets no badge, fires no prompt; popup (Task 10) will say "sign in".
  - Free + auto mode: opening a fresh site shows a "Scan this site?" notification; clicking **Scan** scans and sets the badge.
  - Pro + auto mode: opening a fresh site auto-scans, badge shows the score, a result notification appears.
  - Revisiting the same domain within 24h sets the badge from cache with no new scan (watch the network tab — no `/api/analyze` call).
  - Manual mode: opening sites does nothing until Task 10's Scan button is used.
  - A `chrome://` tab clears the badge and does nothing.

- [ ] **Step 4: Commit**

```bash
git add extension/background.js
git commit -m "feat: background service worker wiring"
```

---

## Task 9: `content.js` — signup detection on the page

**Files:**
- Modify: `extension/content.js` (replace the Task 2 stub)
- Modify: `extension/manifest.json` (add `web_accessible_resources` for `lib/signup.js`)

**Interfaces:**
- Consumes: `detectSignup` (signup.js).
- Produces: sends `{ type: "signup-detected" }` to the background once per page when a signup/agreement surface is present.

MV3 content scripts can't be declared as ES modules, so `content.js` dynamically imports the shared heuristic via its extension URL; `signup.js` must be web-accessible for that import to resolve.

- [ ] **Step 1: Add `web_accessible_resources` to `manifest.json`**

```json
  "web_accessible_resources": [
    { "resources": ["lib/signup.js"], "matches": ["http://*/*", "https://*/*"] }
  ]
```

- [ ] **Step 2: Implement `content.js`**

```js
// extension/content.js
(async () => {
  const { detectSignup } = await import(chrome.runtime.getURL("lib/signup.js"));
  let fired = false;

  function check() {
    if (fired) return;
    if (detectSignup(document)) {
      fired = true;
      chrome.runtime.sendMessage({ type: "signup-detected" });
      observer.disconnect();
    }
  }

  // Debounced re-check as SPA auth forms mount after load.
  let t = null;
  const observer = new MutationObserver(() => {
    clearTimeout(t);
    t = setTimeout(check, 500);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  check();
  // Stop watching after 20s regardless, to avoid a permanent observer.
  setTimeout(() => observer.disconnect(), 20000);
})();
```

- [ ] **Step 3: Reload the extension.**

- [ ] **Step 4: Manual verification**
  - Visit a known signup page (e.g. a service's `/register`). Free+auto: the "Scan before you agree?" notification appears once. Pro+auto: it auto-scans.
  - A plain content page fires nothing (check the service-worker console for a single or zero `signup-detected`).
  - Navigating a SPA to its signup view still triggers (MutationObserver path).

- [ ] **Step 5: Commit**

```bash
git add extension/content.js extension/manifest.json
git commit -m "feat: content-script signup detection"
```

---

## Task 10: Popup UI

**Files:**
- Modify: `extension/popup.html`, `extension/popup.css`, `extension/popup.js` (replace Task 2 placeholders)

**Interfaces:**
- Consumes: `BASE_URL` (config.js); background messages `get-view`, `set-mode`, `scan-now`.
- Produces: the user-facing popup — plan status, auto/manual toggle, current result, Scan button.

Verification is the manual checklist in Step 4.

- [ ] **Step 1: Write `popup.html`**

```html
<!doctype html>
<html>
  <head><meta charset="utf-8" /><link rel="stylesheet" href="popup.css" /></head>
  <body>
    <header><strong>RedFlag</strong><span id="plan"></span></header>
    <label class="row"><span>Auto scan</span>
      <input type="checkbox" id="mode" /></label>
    <button id="scan">Scan this site</button>
    <section id="result"></section>
    <script type="module" src="popup.js"></script>
  </body>
</html>
```

- [ ] **Step 2: Write `popup.css`**

```css
body { width: 320px; font: 13px system-ui, sans-serif; margin: 0; padding: 12px; }
header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.row { display: flex; justify-content: space-between; align-items: center; margin: 8px 0; }
button { width: 100%; padding: 8px; border: 0; border-radius: 6px; background: #E11D48; color: #fff; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
#result { margin-top: 10px; }
.score { font-size: 24px; font-weight: 700; }
.finding { border-top: 1px solid #eee; padding: 6px 0; }
.sev-high { color: #E11D48; } .sev-medium { color: #D97706; } .sev-low { color: #16A34A; }
a { color: #E11D48; }
```

- [ ] **Step 3: Write `popup.js`**

```js
// extension/popup.js
import { BASE_URL } from "./config.js";

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

function renderResult(result) {
  const el = $("result");
  if (!result) { el.textContent = "No scan yet for this site."; return; }
  if (!result.ok) {
    if (String(result.error).includes("noCredits")) {
      el.innerHTML = `Out of free scans. <a href="${BASE_URL}/profile" target="_blank">Upgrade</a>.`;
    } else {
      el.textContent = `Scan failed. Try again.`;
    }
    return;
  }
  const findings = (result.findings || []).slice(0, 5).map((f) =>
    `<div class="finding sev-${f.severity}"><strong>${f.title}</strong><br>${f.description}</div>`
  ).join("");
  el.innerHTML = `<div class="score">${result.score}/100</div><p>${result.summary || ""}</p>${findings}`;
}

async function refresh() {
  const view = await send({ type: "get-view" });
  const { mode, plan, result } = view || {};
  if (!plan) {
    $("plan").innerHTML = `<a href="${BASE_URL}/login" target="_blank">Sign in</a>`;
    $("scan").disabled = true;
    $("result").textContent = "Sign in at itsflag.com to scan.";
    return;
  }
  $("plan").textContent = plan.isPro ? "Pro" : `Free · ${plan.creditsLeft ?? 0} left`;
  $("mode").checked = mode === "auto";
  renderResult(result);
}

$("mode").addEventListener("change", (e) =>
  send({ type: "set-mode", mode: e.target.checked ? "auto" : "manual" }));

$("scan").addEventListener("click", async () => {
  $("scan").disabled = true;
  $("scan").textContent = "Scanning…";
  await send({ type: "scan-now" });
  $("scan").textContent = "Scan this site";
  $("scan").disabled = false;
  refresh();
});

refresh();
```

- [ ] **Step 4: Manual verification**
  - Logged out: popup shows a "Sign in" link, Scan disabled.
  - Logged in free: header shows "Free · N left"; toggle reflects mode; flipping it changes behavior on the next page open.
  - Click **Scan** on a site → spinner text → score + findings render; badge updates.
  - Pro account: header shows "Pro"; auto scans already populated the result.
  - Out-of-credits scan shows the upgrade link.

- [ ] **Step 5: Commit**

```bash
git add extension/popup.html extension/popup.css extension/popup.js
git commit -m "feat: extension popup UI"
```

---

## Final verification

- [ ] Run all unit tests: `npm run test:ext` (cache, api, signup, state) and `npx vitest run src/lib/auth/me.test.ts` — all green.
- [ ] Run `npm run build` — the Next app still builds with `/api/me` present.
- [ ] Walk the full manual E2E checklist from the spec: free auto (prompt), pro auto (silent + badge), manual (button only), signup prompt, cached revisit, logged-out state.
- [ ] Confirm the extension only ever calls the RedFlag origin (network tab shows no third-party requests).
