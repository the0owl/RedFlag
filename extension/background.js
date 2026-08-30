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
