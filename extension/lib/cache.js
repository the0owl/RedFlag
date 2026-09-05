// extension/lib/cache.js
export const TTL_MS = 24 * 60 * 60 * 1000;
const KEY_PREFIX = "scan:";
// The negative twin of a score: why this site has none. Same day-long memory, so
// a site that adds a Terms page tomorrow is scanned again tomorrow.
const FAIL_PREFIX = "nodoc:";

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

/**
 * True when two URLs name the same site, by the same rule the cache keys use —
 * so `https://www.youtube.com/` and `https://youtube.com` are one site, and an
 * unparseable or non-http URL matches nothing.
 */
export function sameSite(a, b) {
  if (!a || !b) return false;
  try {
    return domainOf(a) === domainOf(b);
  } catch {
    return false;
  }
}

export async function getCached(storage, url, now = Date.now()) {
  const key = keyFor(url);
  const got = await storage.get(key);
  const entry = got?.[key];
  if (!entry) return null;
  if (now - entry.ts > TTL_MS) return null;
  return entry;
}

// Roughly a fortnight of heavy browsing before the oldest sites start dropping.
export const MAX_ENTRIES = 200;

/**
 * Forget what the cache can no longer serve, and the oldest sites past the cap.
 *
 * Expiry was a read-time rule only, so nothing was ever deleted: every site ever
 * scanned kept its entry for good. chrome.storage.local is capped, and once it
 * is full `set` starts rejecting — which surfaces as a scan that fails every
 * time, with nothing in the extension able to clear it. Both records a site can
 * have are swept, on the same rules, for the same reason.
 */
export async function pruneCache(storage, now = Date.now()) {
  const all = (await storage.get(null)) ?? {};
  const drop = [];
  for (const prefix of [KEY_PREFIX, FAIL_PREFIX]) {
    const live = [];
    for (const [k, v] of Object.entries(all)) {
      if (!k.startsWith(prefix)) continue;
      if (v?.ts && now - v.ts <= TTL_MS) live.push([k, v]);
      else drop.push(k);
    }
    // Least recently written sites go first.
    live.sort((a, b) => b[1].ts - a[1].ts);
    drop.push(...live.slice(MAX_ENTRIES).map(([k]) => k));
  }
  if (drop.length) await storage.remove(drop);
  return drop;
}

export async function putCached(storage, url, entry, now = Date.now()) {
  const key = keyFor(url);
  await storage.set({ [key]: { ...entry, ts: entry.ts ?? now } });
  // Housekeeping rides along with the only writer there is.
  await pruneCache(storage, now);
}

/**
 * Remember that a site has nothing for us to score, and why.
 *
 * A score is remembered so the site does not pay to be scanned twice; the reason
 * a site has no score is worth remembering for the same reason. Without it, auto
 * scan re-scans a site with no Terms page on every single visit — announcing the
 * same news each time — and the popup forgets what it found the moment the user
 * scans anything else. Only failures that describe the site are stored here; see
 * REMEMBERED in errors.js.
 */
export async function putFailure(storage, url, error, now = Date.now()) {
  await storage.set({ [FAIL_PREFIX + domainOf(url)]: { error, ts: now } });
  await pruneCache(storage, now);
}

export async function getFailure(storage, url, now = Date.now()) {
  const key = FAIL_PREFIX + domainOf(url);
  const entry = (await storage.get(key))?.[key];
  if (!entry || now - entry.ts > TTL_MS) return null;
  return entry;
}

/** A site that scans successfully is no longer a site with nothing to score. */
export async function clearFailure(storage, url) {
  await storage.remove(FAIL_PREFIX + domainOf(url));
}
