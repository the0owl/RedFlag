// Drives the real background.js over a mocked chrome, asserting the contracts
// the popup and the browser depend on: every message gets an answer, the badge
// belongs to the site in the tab, and auto scan actually scans.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fakeStorage } from "./fake-storage.js";
import { PREFIX } from "../lib/progress.js";

function mockChrome() {
  const data = {};
  const listeners = {};
  const calls = { badge: [], notifications: [] };
  const on = (name) => ({ addListener: (fn) => { listeners[name] = fn; } });
  let tab = { id: 7, url: "https://www.youtube.com/watch?v=x", active: true };
  globalThis.chrome = {
    storage: { local: fakeStorage(data) },
    action: {
      async setBadgeText(a) { calls.badge.push(a); },
      async setBadgeBackgroundColor(a) { calls.badge.at(-1).color = a.color; },
    },
    notifications: {
      create: (...a) => { calls.notifications.push(a); },
      clear() {},
      onButtonClicked: on("notifButton"),
    },
    tabs: {
      onUpdated: on("tabUpdated"),
      onActivated: on("tabActivated"),
      async get() { return tab; },
      async query() { return tab ? [tab] : []; },
    },
    runtime: { onMessage: on("message") },
  };
  return { data, listeners, calls, setTab: (t) => { tab = t; } };
}

/** Ask the background what the popup would receive, the way the popup asks. */
function ask(listeners, msg, ms = 300) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no response: sendResponse was never called")), ms);
    const kept = listeners.message(msg, {}, (res) => { clearTimeout(timer); resolve(res); });
    // The popup awaits a response, so the handler must claim the async slot.
    if (kept !== true) { clearTimeout(timer); reject(new Error("handler did not return true")); }
  });
}

const ok = (body) => new Response(JSON.stringify(body), {
  status: 200, headers: { "content-type": "application/json" },
});
const ndjson = (...lines) => new Response(lines.map((l) => JSON.stringify(l) + "\n").join(""), {
  status: 200, headers: { "content-type": "application/x-ndjson" },
});

/** An /api/analyze response the test finishes by hand, to observe a live scan. */
function pending() {
  let controller;
  const body = new ReadableStream({ start(c) { controller = c; } });
  return {
    res: new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } }),
    push(line) { controller.enqueue(new TextEncoder().encode(JSON.stringify(line) + "\n")); },
    finish(line = SCAN_LINE) { this.push(line); controller.close(); },
  };
}

const FREE = { isPro: false, creditsLeft: 3 };
const PRO = { isPro: true, creditsLeft: 0 };
const SCAN_LINE = {
  type: "result", scanId: "s1", scannedUrl: "https://www.youtube.com/t/terms",
  result: { toxicity_score: 72, summary: "Rough.", findings: [{ severity: "high" }] },
};

/** Route fetch by endpoint, so a failing /api/me does not also break /analyze. */
function routes({ me = () => ok(FREE), analyze = () => ndjson(SCAN_LINE) } = {}) {
  globalThis.fetch = vi.fn(async (url, init) =>
    String(url).includes("/api/me") ? me(url, init) : analyze(url, init));
}

let env;
beforeEach(async () => {
  vi.resetModules();
  env = mockChrome();
  routes();
  await import("../background.js");
});

describe("get-view", () => {
  it("answers even when the plan lookup fails", async () => {
    routes({ me: () => { throw new Error("net"); } });
    const view = await ask(env.listeners, { type: "get-view" });
    // Unreachable is not signed out, and the popup has to be told which.
    expect(view.offline).toBe(true);
    expect(view.plan).toBeNull();
  });

  it("answers when the plan lookup returns 500", async () => {
    routes({ me: () => new Response("boom", { status: 500 }) });
    expect(await ask(env.listeners, { type: "get-view" })).toMatchObject({ offline: true });
  });

  it("keeps serving the last known plan when the network drops", async () => {
    await ask(env.listeners, { type: "get-view" }); // establishes the plan
    routes({ me: () => { throw new Error("net"); } });
    const view = await ask(env.listeners, { type: "get-view" });
    expect(view).toMatchObject({ offline: false, plan: FREE });
  });

  it("reports the tab's origin, never its path or query", async () => {
    const view = await ask(env.listeners, { type: "get-view" });
    expect(view.site).toBe("https://www.youtube.com");
  });

  it("answers for a tab that cannot be scanned", async () => {
    env.setTab({ id: 7, url: "chrome://newtab", active: true });
    expect(await ask(env.listeners, { type: "get-view" })).toMatchObject({ site: null, result: null });
  });
});

describe("message handling", () => {
  it("answers an unknown message instead of leaving the popup waiting", async () => {
    expect(await ask(env.listeners, { type: "nonsense" })).toMatchObject({ ok: false });
  });

  it("answers scan-now on a tab that cannot be scanned", async () => {
    env.setTab({ id: 7, url: "file:///tmp/x.html", active: true });
    expect(await ask(env.listeners, { type: "scan-now" })).toEqual({ ok: false, error: "unsupported tab" });
  });
});

describe("auto scan", () => {
  it("scans the tab already open when it is switched on", async () => {
    routes({ me: () => ok(PRO) });
    env.data.mode = "auto"; // what the popup writes
    await ask(env.listeners, { type: "evaluate-now" });
    const posted = globalThis.fetch.mock.calls.find(([u]) => String(u).includes("/api/analyze"));
    expect(posted).toBeTruthy();
    // The origin alone is scanned: the video id in the tab URL never leaves.
    expect(JSON.parse(posted[1].body)).toEqual({ url: "https://www.youtube.com", language: "en" });
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "72" });
  });

  it("offers a scan to a free user rather than spending a credit", async () => {
    env.data.mode = "auto";
    await ask(env.listeners, { type: "evaluate-now" });
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes("/api/analyze"))).toBe(false);
    // A suppressed notification would be the only sign, so the icon marks it too.
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "?" });
    expect(env.calls.notifications.at(-1)[0]).toMatch(/^prompt:7\|https:\/\/www\.youtube\.com$/);
  });

  it("runs the offered scan from the notification alone", async () => {
    routes({ me: () => ok(FREE) });
    env.listeners.notifButton("prompt:7|https://www.youtube.com", 0);
    // The service worker may have restarted since the prompt appeared, so the
    // button must not depend on anything held in memory.
    await vi.waitFor(() =>
      expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes("/api/analyze"))).toBe(true));
  });

  it("does nothing when the plan is unknown", async () => {
    routes({ me: () => { throw new Error("net"); } });
    env.data.mode = "auto";
    await ask(env.listeners, { type: "evaluate-now" });
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes("/api/analyze"))).toBe(false);
    expect(env.calls.notifications).toHaveLength(0);
  });
});

describe("scan progress", () => {
  // Stored one key per site; read back by site, the way the popup asks.
  const scans = () => Object.fromEntries(
    Object.entries(env.data)
      .filter(([k]) => k.startsWith(PREFIX))
      .map(([k, v]) => [k.slice(PREFIX.length), v]));
  const analyzed = () => globalThis.fetch.mock.calls.filter(([u]) => String(u).includes("/api/analyze"));

  it("is on record for the site while the scan runs, and gone once it ends", async () => {
    const live = pending();
    routes({ me: () => ok(PRO), analyze: () => live.res });
    const done = ask(env.listeners, { type: "scan-now" }, 2000);

    await vi.waitFor(() => expect(scans()).toMatchObject({ "youtube.com": { tabId: 7 } }));
    // A popup opened mid-scan is told which scan is running for its tab.
    const view = await ask(env.listeners, { type: "get-view" });
    expect(view.scanning).toMatchObject({ site: "https://www.youtube.com", tabId: 7 });
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "…" });

    live.finish();
    await done;
    expect(scans()).toEqual({});
    expect(env.calls.badge.at(-1)).toMatchObject({ text: "72" });
  });

  it("keeps two sites scanning at once apart, and reports the tab's own", async () => {
    const yt = pending();
    const ex = pending();
    routes({
      me: () => ok(PRO),
      analyze: (_url, init) => (JSON.parse(init.body).url.includes("youtube") ? yt.res : ex.res),
    });
    // Two tabs, two scans, neither of them the other's business.
    env.listeners.notifButton("prompt:9|https://example.com", 0);
    const done = ask(env.listeners, { type: "scan-now" }, 2000);
    await vi.waitFor(() => expect(Object.keys(scans()).sort()).toEqual(["example.com", "youtube.com"]));

    expect((await ask(env.listeners, { type: "get-view" })).scanning.site).toBe("https://www.youtube.com");
    env.setTab({ id: 9, url: "https://example.com/signup", active: true });
    expect((await ask(env.listeners, { type: "get-view" })).scanning.site).toBe("https://example.com");

    yt.finish();
    ex.finish();
    await done;
    await vi.waitFor(() => expect(scans()).toEqual({}));
  });

  it("marks the switch to the backup model on the scan it happened to", async () => {
    const live = pending();
    routes({ me: () => ok(PRO), analyze: () => live.res });
    const done = ask(env.listeners, { type: "scan-now" }, 2000);
    live.push({ type: "fallback" });
    // The popup changes its steps and its copy on the strength of this alone.
    await vi.waitFor(() => expect(scans()["youtube.com"]).toMatchObject({ fallback: true }));
    live.finish();
    await done;
  });

  it("does not start a second scan of a site already scanning", async () => {
    const live = pending();
    routes({ me: () => ok(PRO), analyze: () => live.res });
    const done = ask(env.listeners, { type: "scan-now" }, 2000);
    await vi.waitFor(() => expect(scans()["youtube.com"]).toBeTruthy());

    // Clicking Scan on top of a running scan would otherwise cost a second credit.
    expect(await ask(env.listeners, { type: "scan-now" })).toEqual({ ok: true });
    expect(analyzed()).toHaveLength(1);
    live.finish();
    await done;
  });

  it("clears the scan when it fails, rather than leaving the popup spinning", async () => {
    routes({ me: () => ok(PRO), analyze: () => ndjson({ type: "error", error: "noCredits" }) });
    await ask(env.listeners, { type: "scan-now" });
    expect(scans()).toEqual({});
    expect(env.data.currentView).toMatchObject({ ok: false, error: "noCredits" });
    // And the working badge goes with it: "…" on a dead scan says it is still
    // going. What replaces it says the scan ended without a score.
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "!" });
  });
});

describe("a site with no terms page", () => {
  const noDocs = () => ndjson({ type: "error", error: "noDocsFound" });
  const analyzed = () => globalThis.fetch.mock.calls.filter(([u]) => String(u).includes("/api/analyze"));

  it("says so outside the popup, which is closed for most scans", async () => {
    routes({ me: () => ok(PRO), analyze: noDocs });
    await ask(env.listeners, { type: "scan-now" });
    // A scan that started, stopped and said nothing is what reads as a bug.
    const [id, opts] = env.calls.notifications.at(-1);
    expect(id).toBe("fail:https://www.youtube.com");
    expect(opts.title).toMatch(/no terms page/i);
    expect(opts.message).toMatch(/youtube\.com/);
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "—" });
  });

  it("remembers it, so auto scan stops asking the same question daily", async () => {
    routes({ me: () => ok(PRO), analyze: noDocs });
    env.data.mode = "auto";
    await ask(env.listeners, { type: "evaluate-now" });
    expect(analyzed()).toHaveLength(1);

    // The same site, opened again: no second scan, and no second notification.
    const noticed = env.calls.notifications.length;
    env.calls.badge.length = 0;
    env.listeners.tabUpdated(7, { status: "complete" }, { active: true, url: "https://www.youtube.com/" });
    await vi.waitFor(() => expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "—" }));
    expect(analyzed()).toHaveLength(1);
    expect(env.calls.notifications).toHaveLength(noticed);
  });

  it("still scans it when the user asks, and forgets the failure once it scores", async () => {
    let firstTry = true;
    routes({
      me: () => ok(PRO),
      analyze: () => (firstTry ? ((firstTry = false), noDocs()) : ndjson(SCAN_LINE)),
    });
    await ask(env.listeners, { type: "scan-now" });
    // The remembered answer speaks for auto scan, never for the Scan button: a
    // site that has just published its terms is one click away, not a day.
    await ask(env.listeners, { type: "scan-now" });
    expect(analyzed()).toHaveLength(2);
    expect(Object.keys(env.data).filter((k) => k.startsWith("nodoc:"))).toEqual([]);
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "72" });
  });

  it("keeps saying so after the user has scanned something else", async () => {
    routes({ me: () => ok(PRO), analyze: noDocs });
    await ask(env.listeners, { type: "scan-now" });
    // currentView now belongs to whatever was scanned last, so without a record
    // of its own this tab would go back to "no scan yet for this site".
    env.data.currentView = { ok: true, score: 5, url: "https://example.com" };
    const view = await ask(env.listeners, { type: "get-view" });
    expect(view.result).toMatchObject({ ok: false, error: "noDocsFound" });
  });

  it("does not remember a failure that says nothing about the site", async () => {
    routes({ me: () => ok(PRO), analyze: () => ndjson({ type: "error", error: "aiUnavailable" }) });
    await ask(env.listeners, { type: "scan-now" });
    // One busy moment must not silence auto scan here for a day.
    expect(Object.keys(env.data).filter((k) => k.startsWith("nodoc:"))).toEqual([]);
    expect(env.calls.badge.at(-1)).toMatchObject({ tabId: 7, text: "!" });
  });
});

describe("the badge follows the tab", () => {
  it("clears a score when the tab moves to a site with no scan", async () => {
    routes({ me: () => ok(PRO) });
    await ask(env.listeners, { type: "scan-now" }); // youtube: badge 72
    expect(env.calls.badge.at(-1)).toMatchObject({ text: "72" });
    // Same tab, different site, nothing scanned there: 72 would be a lie.
    env.listeners.tabUpdated(7, { status: "complete" }, { active: true, url: "https://example.com/" });
    await vi.waitFor(() => expect(env.calls.badge.at(-1)).toEqual({ tabId: 7, text: "" }));
  });

  it("colours the score by risk, matching the report", async () => {
    routes({ me: () => ok(PRO) });
    await ask(env.listeners, { type: "scan-now" });
    expect(env.calls.badge.at(-1).color).toBe("#C32228"); // 72 is high risk
  });
});
