// extension/background.js
import { getCached, putCached, putFailure, getFailure, clearFailure } from "./lib/cache.js";
import { scan, fetchMe } from "./lib/api.js";
import { decideAction, getMode } from "./lib/state.js";
import { viewFor } from "./lib/view.js";
import { startScan, markFallback, endScan, progressFor } from "./lib/progress.js";
import { failureFor, isRemembered } from "./lib/errors.js";

const storage = chrome.storage.local;

// A real plan is worth holding on to for a while. "Signed out" is re-checked
// often, so signing in on the website is noticed without a five minute wait.
const PLAN_TTL = 5 * 60 * 1000;
const SIGNED_OUT_TTL = 30 * 1000;
let planCache = { plan: undefined, ts: 0 }; // undefined: never established

/**
 * The user's plan, null when signed out — and never throwing.
 *
 * A lookup that fails means the plan is *unknown*, which is not the same as
 * signed out: reporting it that way would pitch a signup at someone who is
 * already paying. Letting it throw was worse still, because it took the caller
 * down with it — which silently disabled auto scan and left the popup waiting
 * on a reply that never arrived.
 */
async function getPlan() {
  const ttl = planCache.plan ? PLAN_TTL : SIGNED_OUT_TTL;
  if (planCache.plan !== undefined && Date.now() - planCache.ts < ttl) {
    return { plan: planCache.plan, offline: false };
  }
  try {
    const plan = await fetchMe(); // null when signed out
    planCache = { plan, ts: Date.now() };
    return { plan, offline: false };
  } catch {
    // Keep serving the last known plan rather than signing someone out over a
    // dropped connection.
    return planCache.plan
      ? { plan: planCache.plan, offline: false }
      : { plan: null, offline: true };
  }
}

// The site's --risk-* tokens, so the badge and the report never disagree.
const RISK = { low: "#207967", medium: "#BA6108", high: "#C32228" };
const INK = "#171A21";

function scoreColor(score) {
  if (score < 34) return RISK.low;
  if (score < 67) return RISK.medium;
  return RISK.high;
}

async function setBadge(tabId, text, color) {
  await chrome.action.setBadgeText({ tabId, text: text == null ? "" : String(text) });
  if (text != null) await chrome.action.setBadgeBackgroundColor({ tabId, color });
}

const showScore = (tabId, score) => setBadge(tabId, score, scoreColor(score));
const clearBadge = (tabId) => setBadge(tabId, null);

async function storeView(result) {
  await storage.set({ currentView: result });
}

function isScannable(url) {
  return typeof url === "string" && /^https?:\/\//.test(url);
}

/**
 * Reduce a tab URL to its origin before it leaves the browser.
 *
 * What we scan is a *site's* legal document, so the path and query are never
 * needed — and sending them leaks. Auto-scan fires on every page load, so the
 * full URL of anything the user opens was being POSTed to /api/analyze and, on
 * the discovery ladder's last rung, handed to an external reader service that
 * then fetched it. A magic-link or password-reset URL for some unrelated site
 * (`/auth/confirm?token=…`) would be disclosed to two third parties and possibly
 * consumed before the user's own click landed. The same applies to unguessable
 * document share links. The origin carries none of that.
 *
 * Returns null for anything unparseable, which callers treat as not scannable.
 */
function siteOrigin(url) {
  if (!isScannable(url)) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Scan a site, with its progress on record for whoever is watching.
 *
 * The progress lives in storage, keyed by site, for two reasons: the popup is
 * destroyed every time it closes, so a scan has to be findable again when it
 * reopens; and two tabs scanning at once are two independent scans, each of
 * which the popup must be able to show on its own.
 */
async function runScan(tabId, url) {
  // Already running for this site: let it finish rather than paying twice.
  if (!(await startScan(storage, url, tabId))) return;
  try {
    await setBadge(tabId, "…", INK);
    const line = await scan({ url, language: "en" }, () => {
      markFallback(storage, url).catch(() => {});
    });
    const entry = {
      scanId: line.scanId, score: line.result.toxicity_score,
      summary: line.result.summary, findings: line.result.findings,
      scannedUrl: line.scannedUrl, ts: Date.now(),
    };
    await putCached(storage, url, entry, entry.ts);
    await clearFailure(storage, url);
    await showScore(tabId, entry.score);
    await storeView({ ok: true, ...entry, url });
    notifyResult(entry);
  } catch (err) {
    const failure = failureFor(err?.message || err);
    // Worth keeping when it describes the site rather than this attempt, so auto
    // scan stops re-scanning a site that has nothing to score and the popup can
    // still say why after the user has scanned something else.
    if (isRemembered(failure.code)) await putFailure(storage, url, failure.code);
    // A score from this site's cache is still true, so it stays. With no score,
    // the badge says what happened instead of going blank: a scan that ends in
    // nothing at all is exactly what reads as a broken extension.
    const cached = await getCached(storage, url);
    await (cached ? showScore(tabId, cached.score) : setBadge(tabId, failure.badge, INK));
    // The raw message, not the code: the popup names the failure itself, and an
    // unrecognised one is worth having in full when it is reported.
    await storeView({ ok: false, error: String(err?.message || err), url });
    notifyFailure(url, failure);
  } finally {
    // Last, and unconditionally: the loading screen is only ever cleared here,
    // so anything that skips it leaves the popup spinning on a finished scan.
    await endScan(storage, url);
  }
}

function notifyResult(entry) {
  chrome.notifications.create({
    type: "basic", iconUrl: "icons/icon128.png",
    title: `ItsFlag: toxicity ${entry.score}/100`,
    message: entry.summary?.slice(0, 180) || "Scan complete.",
  });
}

/**
 * A finished scan reports its outcome whether or not it produced a score.
 *
 * The popup is closed for most scans — auto scan runs on page load, and a manual
 * one outlives the popup the moment the user clicks the page. Without this, a
 * site with no Terms page was a scan that started, stopped, and said nothing.
 * The id is per site, so revisiting one replaces its old notice instead of
 * stacking another copy of the same news.
 */
function notifyFailure(url, failure) {
  chrome.notifications.create(`fail:${url}`, {
    type: "basic", iconUrl: "icons/icon128.png",
    title: `ItsFlag: ${failure.title}`,
    message: `${hostname(url)} — ${failure.detail}`,
  });
}

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const PROMPT_PREFIX = "prompt:";

function promptToScan(tabId, url, trigger) {
  // The target rides along in the notification id. An in-memory map would not
  // survive the service worker being recycled while the notification sits on
  // screen, and then the Scan button would do nothing at all. Reusing the id
  // for a site also replaces its own earlier prompt instead of stacking.
  chrome.notifications.create(`${PROMPT_PREFIX}${tabId}|${url}`, {
    type: "basic", iconUrl: "icons/icon128.png",
    title: trigger === "signup" ? "Scan before you agree?" : "Scan this site?",
    message: trigger === "signup"
      ? "Check this site's Terms before you sign up."
      : new URL(url).hostname,
    buttons: [{ title: "Scan" }, { title: "Dismiss" }],
  });
}

chrome.notifications.onButtonClicked.addListener((id, btn) => {
  if (!String(id).startsWith(PROMPT_PREFIX)) return;
  chrome.notifications.clear(id);
  if (btn !== 0) return;
  const sep = id.indexOf("|");
  runScan(Number(id.slice(PROMPT_PREFIX.length, sep)), id.slice(sep + 1));
});

async function handleTab(tabId, rawUrl, trigger = "open") {
  try {
    // Everything past this point works with the origin only — never the full URL.
    const url = siteOrigin(rawUrl);
    if (!url) return await clearBadge(tabId);
    const [mode, { plan, offline }] = await Promise.all([getMode(storage), getPlan()]);
    const cached = await getCached(storage, url);
    const failed = cached ? null : await getFailure(storage, url);
    // The badge belongs to the tab and the tab has moved on, so a score from
    // the site before this one must not be left sitting on it. A site known to
    // have nothing to score keeps saying so, rather than looking unscanned.
    if (cached) await showScore(tabId, cached.score);
    else if (failed) await setBadge(tabId, failureFor(failed.error).badge, INK);
    else await clearBadge(tabId);
    // Signed out, or no idea: the cached badge is all we can honestly offer.
    if (offline || !plan) return;
    // Nothing here to scan, and we already know it: scanning again on every
    // visit would spend a request, or a prompt, to repeat itself. The Scan button
    // ignores this — an explicit ask always gets a fresh scan.
    if (failed) return;
    const action = decideAction({ mode, isPro: plan.isPro, cached: !!cached });
    if (action === "scan") await runScan(tabId, url);
    else if (action === "prompt") {
      // Notifications can be switched off at the OS level, so mark the icon as
      // well — otherwise auto scan looks like it did nothing whatsoever.
      await setBadge(tabId, "?", INK);
      promptToScan(tabId, url, trigger);
    }
  } catch (err) {
    // Tabs close and networks drop mid-flight. Neither is worth a broken worker.
    console.warn("[itsflag] tab handling failed", err);
  }
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete" && tab.active) handleTab(tabId, tab.url, "open");
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab) handleTab(tabId, tab.url, "open");
});

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

/** Answers for the popup and the content script. One reply per message. */
async function handleMessage(msg, sender) {
  if (msg.type === "signup-detected") {
    if (sender.tab?.id) await handleTab(sender.tab.id, sender.tab.url, "signup");
    return { ok: true };
  }
  if (msg.type === "get-view") {
    const site = siteOrigin((await activeTab())?.url);
    const [{ plan, offline }, stored, scanning] = await Promise.all([
      getPlan(), storage.get("currentView"), progressFor(storage, site),
    ]);
    // The mode is not reported back: the popup owns that setting and reads it
    // straight from storage, so there is only ever one answer to trust.
    // `scanning` is scoped to the tab's site by the same rule as the result, so a
    // scan running in another tab never shows up here.
    return { plan, offline, site, scanning, result: await viewFor(storage, site, stored?.currentView) };
  }
  if (msg.type === "evaluate-now") {
    // Auto scan was just switched on. It should apply to the tab the user is
    // looking at, not only to the next page they open.
    const tab = await activeTab();
    if (tab) await handleTab(tab.id, tab.url, "mode-change");
    return { ok: true };
  }
  if (msg.type === "scan-now") {
    const tab = await activeTab();
    const url = siteOrigin(tab?.url);
    if (!url) return { ok: false, error: "unsupported tab" };
    await runScan(tab.id, url);
    return { ok: true };
  }
  return { ok: false, error: `unknown message: ${msg.type}` };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Every sender awaits its reply, so a failure has to answer too. Dropping the
  // response left the popup waiting forever, with its controls still hidden.
  handleMessage(msg, sender).then(sendResponse, (err) => {
    console.warn("[itsflag] message failed", msg?.type, err);
    sendResponse({ ok: false, error: String(err?.message || err) });
  });
  return true; // async sendResponse
});
