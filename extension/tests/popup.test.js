// Drives the real popup.js over the real popup.html, because the bug worth
// keeping out is a timing one: a reply from the service worker arriving after
// the user has flipped the switch.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import HTML from "../popup.html?raw";
import { STEPS, FALLBACK_STEPS, STEP_MS } from "../lib/progress.js";

const BODY = HTML.match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, "");

const $ = (id) => document.getElementById(id);
const FREE = { isPro: false, creditsLeft: 3 };

// The loading screen ticks on an interval that a real popup takes to the grave
// with it. Here the module outlives its DOM, so the timers are collected.
const timers = [];
const realSetInterval = globalThis.setInterval;
globalThis.setInterval = (fn, ms) => {
  const id = realSetInterval(fn, ms);
  timers.push(id);
  return id;
};

/** A popup with the service worker's replies under the test's control. */
function mount() {
  document.body.innerHTML = BODY;
  const data = {};
  const sent = [];
  const watchers = [];
  let answer = null; // set per test: msg -> reply, or a promise
  globalThis.chrome = {
    storage: {
      local: {
        async get(k) { return { [k]: data[k] }; },
        async set(o) { Object.assign(data, o); },
      },
      onChanged: { addListener: (fn) => watchers.push(fn) },
    },
    runtime: { sendMessage: (msg) => { sent.push(msg); return Promise.resolve(answer(msg)); } },
  };
  return {
    data, sent,
    reply: (fn) => { answer = fn; },
    // What the service worker's own writes look like from in here.
    write: (changes) => watchers.forEach((fn) => fn(changes, "local")),
  };
}

let env;
beforeEach(() => {
  vi.resetModules();
  env = mount();
});
afterEach(() => {
  timers.forEach(clearInterval);
  timers.length = 0;
});

const load = () => import("../popup.js");
const settled = () => vi.waitFor(() => expect($("controls").hidden).toBe(false));

describe("the auto scan switch", () => {
  it("stays on when a late reply lands after it is flipped", async () => {
    let land;
    const slow = new Promise((r) => { land = r; }); // a cold service worker
    env.reply((msg) => (msg.type === "get-view" ? slow : { ok: true }));
    await load();

    $("mode").checked = true;
    $("mode").dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(env.data.mode).toBe("auto"));

    land({ plan: FREE, site: "https://www.youtube.com", result: null });
    await settled();
    // The reply carries no opinion about the mode, so it cannot revert it.
    expect($("mode").checked).toBe(true);
    expect(env.data.mode).toBe("auto");
  });

  it("persists without asking the service worker to do it", async () => {
    env.reply((msg) => (msg.type === "get-view"
      ? { plan: FREE, site: "https://www.youtube.com", result: null } : { ok: true }));
    await load();
    await settled();

    $("mode").checked = true;
    $("mode").dispatchEvent(new Event("change"));
    // Auto scan applies to the tab in front of the user, not just the next one.
    await vi.waitFor(() => expect(env.sent.some((m) => m.type === "evaluate-now")).toBe(true));
    expect(env.data.mode).toBe("auto");
    // A worker that is asleep, or a popup that closes first, must not lose it.
    expect(env.sent.some((m) => m.type === "set-mode")).toBe(false);
  });

  it("opens showing what storage says, before any reply arrives", async () => {
    env.data.mode = "auto";
    env.reply(() => new Promise(() => {})); // never answers
    await load();
    await vi.waitFor(() => expect($("mode").checked).toBe(true));
  });

  it("says what auto scan will do on this plan", async () => {
    env.reply((msg) => (msg.type === "get-view"
      ? { plan: FREE, site: "https://www.youtube.com", result: null } : { ok: true }));
    await load();
    await settled();
    expect($("mode-hint").hidden).toBe(true);

    $("mode").checked = true;
    $("mode").dispatchEvent(new Event("change"));
    expect($("mode-hint").textContent).toMatch(/asked first/);
  });
});

describe("what the popup shows", () => {
  it("pitches the extension when nobody is signed in", async () => {
    env.reply(() => ({ plan: null, site: "https://www.youtube.com", result: null }));
    await load();
    await vi.waitFor(() => expect($("result").textContent).toMatch(/Nobody reads the terms/));
    // No point offering a scan there is no account to run it with.
    expect($("controls").hidden).toBe(true);
  });

  it("says the site is unreachable instead of pitching a signup", async () => {
    env.reply(() => ({ plan: null, offline: true, site: null, result: null }));
    await load();
    await vi.waitFor(() => expect($("result").textContent).toMatch(/Can't reach itsflag\.com/));
    expect($("scan").disabled).toBe(true);
    // The switch is local, so it still works with the network down.
    expect($("controls").hidden).toBe(false);
  });

  it("survives a service worker that never answers at all", async () => {
    env.reply(() => Promise.reject(new Error("Receiving end does not exist")));
    await load();
    await vi.waitFor(() => expect($("result").textContent).toMatch(/Can't reach itsflag\.com/));
  });

  it("shows the report for the site in the tab", async () => {
    env.reply(() => ({
      plan: FREE, site: "https://www.youtube.com",
      result: { ok: true, score: 72, findings: [{ severity: "high" }], scanId: "s1",
        scannedUrl: "https://www.youtube.com/t/terms", ts: Date.now(), url: "https://www.youtube.com" },
    }));
    await load();
    await settled();
    expect($("result").textContent).toMatch(/High risk/);
    expect($("result").textContent).toMatch(/youtube\.com/);
  });

  it("says the site has no terms page, rather than blaming the scan", async () => {
    env.reply(() => ({
      plan: FREE, site: "https://www.youtube.com",
      result: { ok: false, error: "noDocsFound", url: "https://www.youtube.com" },
    }));
    await load();
    // "Scan failed. Try again." was a lie here: there is nothing to retry.
    await vi.waitFor(() => expect($("result").textContent).toMatch(/no terms page/i));
    expect($("result").textContent).not.toMatch(/Try again/);
    // The site it is about, and the one thing that can actually help.
    expect($("result").textContent).toMatch(/youtube\.com/);
    expect($("result").querySelector("a[href]").href).toContain("itsflag.com");
  });

  it("offers a way back in when the session has expired", async () => {
    env.reply(() => ({
      plan: FREE, site: "https://www.youtube.com",
      result: { ok: false, error: "unauthenticated", url: "https://www.youtube.com" },
    }));
    await load();
    await vi.waitFor(() => expect($("result").textContent).toMatch(/session expired/i));
  });
});

const YT = "https://www.youtube.com";
const REPORT = {
  ok: true, score: 72, findings: [{ severity: "high" }], scanId: "s1",
  scannedUrl: "https://www.youtube.com/t/terms", ts: Date.now(), url: YT,
};
/** What the worker answers while this tab's site is being scanned. */
const scanningView = (entry = {}, result = null) => ({
  plan: FREE, site: YT, result,
  scanning: { site: YT, tabId: 7, startedAt: Date.now(), ...entry },
});
const loaded = () => vi.waitFor(() => expect($("load-step")).toBeTruthy());

describe("the loading screen", () => {
  it("shows the scan running on this tab's site", async () => {
    env.reply(() => scanningView());
    await load();
    await loaded();
    expect($("load-step").textContent).toBe(STEPS[0]);
    expect($("load-count").textContent).toBe(`1 / ${STEPS.length}`);
    expect($("result").textContent).toMatch(/youtube\.com/);
    // Nothing to click while it runs: a second scan would only cost a credit.
    expect($("scan").disabled).toBe(true);
    expect($("scan").textContent).toMatch(/Scanning/);
  });

  it("opens where the scan actually is, not back at the first step", async () => {
    // The popup was closed for the first few seconds of this scan.
    env.reply(() => scanningView({ startedAt: Date.now() - STEP_MS * 2 - 50 }));
    await load();
    await vi.waitFor(() => expect($("load-count")?.textContent).toBe(`3 / ${STEPS.length}`));
    expect($("load-step").textContent).toBe(STEPS[2]);
  });

  it("says when the backup model has taken over", async () => {
    env.reply(() => scanningView({ fallback: true, fallbackAt: Date.now() }));
    await load();
    await vi.waitFor(() => expect($("load-step")?.textContent).toBe(FALLBACK_STEPS[0]));
    expect($("load-count").textContent).toBe(`1 / ${FALLBACK_STEPS.length}`);
    expect($("result").textContent).toMatch(/backup model/i);
    expect($("load-fill").classList.contains("is-fallback")).toBe(true);
  });

  it("takes precedence over the report it is about to replace", async () => {
    // Rescanning a site already scanned: the old score is not what is happening.
    env.reply(() => scanningView({}, REPORT));
    await load();
    await loaded();
    expect($("result").textContent).not.toMatch(/High risk/);
  });
});

describe("following the service worker", () => {
  it("shows the report by itself when the scan ends", async () => {
    let view = scanningView();
    env.reply(() => view);
    await load();
    await loaded();

    // The scan the worker finishes is the scan the popup was watching.
    view = { plan: FREE, site: YT, result: REPORT };
    env.write({ "scanning:youtube.com": { oldValue: { site: YT } } });
    await vi.waitFor(() => expect($("result").textContent).toMatch(/High risk/));
    expect($("scan").disabled).toBe(false);
    expect($("scan").textContent).toBe("Scan this site");
  });

  it("picks up a scan started by auto scan while it was open", async () => {
    let view = { plan: FREE, site: YT, result: null };
    env.reply(() => view);
    await load();
    await settled();
    expect($("load-step")).toBeNull();

    view = scanningView();
    env.write({ "scanning:youtube.com": { newValue: { site: YT } } });
    await loaded();
  });

  it("ignores storage writes that are not about a scan", async () => {
    env.reply(() => ({ plan: FREE, site: YT, result: null }));
    await load();
    await settled();
    const asked = env.sent.filter((m) => m.type === "get-view").length;
    // The popup's own mode write lands here too; re-asking on it is pure noise.
    env.write({ mode: { newValue: "auto" } });
    env.write({ "scan:youtube.com": { newValue: {} } });
    expect(env.sent.filter((m) => m.type === "get-view")).toHaveLength(asked);
  });
});
