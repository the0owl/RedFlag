// extension/lib/progress.js
import { domainOf } from "./cache.js";

/**
 * One key per site, the way the cache does it.
 *
 * A single map of all in-flight scans looked simpler and was wrong: two scans
 * finishing at the same moment each read the map, removed their own site and
 * wrote it back, so the later write resurrected the entry the earlier one had
 * just deleted — leaving a site with a loading screen and no scan behind it
 * until the entry went stale. Separate keys cannot overwrite each other.
 */
export const PREFIX = "scanning:";

/**
 * The copy and cadence of the website's loading state, so a scan reads the same
 * in the popup as it does in the app. /api/analyze reports no stages — only an
 * optional `fallback` line and then the result — so the steps are paced on the
 * clock in both places.
 */
export const STEPS = [
  "Connecting to servers…",
  "Locating legal documents…",
  "Extracting the fine print…",
  "Analyzing clauses for traps…",
  "Generating your report…",
];
export const FALLBACK_STEPS = [
  "Retrying with the backup model…",
  "Backup model is reading the fine print…",
  "Almost there, generating your report…",
];
export const FALLBACK_NOTICE = "Primary model unavailable. Switching to the backup model.";
export const STEP_MS = 1600;
export const FALLBACK_STEP_MS = 2600;

/**
 * Past /api/analyze's own 300s ceiling. Nothing legitimate outlives it, so an
 * older entry belongs to a scan whose service worker was recycled mid-flight —
 * and keeping it would leave the popup spinning for that site forever, with the
 * scan button disabled and no way back.
 */
export const STALE_MS = 5 * 60 * 1000;

function keyFor(site) {
  try {
    return PREFIX + domainOf(site);
  } catch {
    return null; // a tab with nothing to scan has nothing to report
  }
}

/** True when a storage change is about some site's scan. */
export function touchesScan(changes) {
  return Object.keys(changes).some((k) => k.startsWith(PREFIX));
}

const fresh = (entry, now) => !!entry?.startedAt && now - entry.startedAt < STALE_MS;

async function readAt(storage, key, now) {
  const got = await storage.get(key);
  const entry = got?.[key];
  return fresh(entry, now) ? entry : null;
}

// Sites whose start is being written right now. Storage is the durable guard,
// but it is a round-trip away, and two triggers for one site — a page finishing
// as the user clicks Scan — can both read "not running" inside that gap.
const starting = new Set();

/**
 * Note a scan starting, and say whether it should run at all.
 *
 * One entry per site rather than per tab: two tabs on the same site are one
 * analysis, and two tabs on different sites are two, each with its own progress.
 * A site already scanning answers false, so a second trigger cannot spend a
 * second credit on the same document.
 */
export async function startScan(storage, site, tabId, now = Date.now()) {
  const key = keyFor(site);
  if (!key || starting.has(key)) return false;
  starting.add(key);
  try {
    if (await readAt(storage, key, now)) return false;
    await storage.set({ [key]: { site, tabId, startedAt: now } });
    return true;
  } finally {
    starting.delete(key);
  }
}

/** The primary model gave out; the steps and their pacing change with it. */
export async function markFallback(storage, site, now = Date.now()) {
  const key = keyFor(site);
  const entry = key && (await readAt(storage, key, now));
  if (!entry) return; // already finished, or never started
  await storage.set({ [key]: { ...entry, fallback: true, fallbackAt: now } });
}

/**
 * Forget a finished scan, and any left behind by a worker that was recycled
 * mid-scan — housekeeping rides along with the only writer that always runs.
 */
export async function endScan(storage, site, now = Date.now()) {
  const key = keyFor(site);
  const all = (await storage.get(null)) ?? {};
  const drop = Object.keys(all).filter((k) => k.startsWith(PREFIX) && !fresh(all[k], now));
  if (key && key in all) drop.push(key);
  if (drop.length) await storage.remove(drop);
}

/**
 * The scan running for the site in front of the user, if any. A scan in another
 * tab has its own entry and is that tab's business, not this popup's.
 */
export async function progressFor(storage, site, now = Date.now()) {
  const key = keyFor(site);
  return key ? readAt(storage, key, now) : null;
}

/**
 * Which step a scan is on, from how long it has been running.
 *
 * Derived rather than stored, so a popup opened six seconds into a scan picks up
 * at step four instead of starting the sequence again — and the service worker
 * keeps no timer of its own. The last step holds: a slow scan waits on
 * "Generating your report…" rather than claiming to be finished.
 */
export function stepFor(entry, now = Date.now()) {
  const fallback = !!entry?.fallback;
  const steps = fallback ? FALLBACK_STEPS : STEPS;
  const per = fallback ? FALLBACK_STEP_MS : STEP_MS;
  // The backup model starts the read over, so its steps time from the switch.
  const since = now - (fallback ? entry.fallbackAt ?? entry.startedAt : entry?.startedAt ?? now);
  const index = Math.min(steps.length - 1, Math.max(0, Math.floor(since / per)));
  return { steps, step: steps[index], index, total: steps.length, fallback };
}

/** m:ss, for a scan that is taking long enough that the user starts counting. */
export function elapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
