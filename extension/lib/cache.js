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
 * time, with nothing in the extension able to clear it.
 */
export async function pruneCache(storage, now = Date.now()) {
  const all = (await storage.get(null)) ?? {};
  const mine = Object.entries(all).filter(([k]) => k.startsWith(KEY_PREFIX));
  const live = [];
  const drop = [];
  for (const [k, v] of mine) {
    if (v?.ts && now - v.ts <= TTL_MS) live.push([k, v]);
    else drop.push(k);
  }
  // Least recently scanned sites go first.
  live.sort((a, b) => b[1].ts - a[1].ts);
  drop.push(...live.slice(MAX_ENTRIES).map(([k]) => k));
  if (drop.length) await storage.remove(drop);
  return drop;
}

export async function putCached(storage, url, entry, now = Date.now()) {
  const key = keyFor(url);
  await storage.set({ [key]: { ...entry, ts: entry.ts ?? now } });
  // Housekeeping rides along with the only writer there is.
  await pruneCache(storage, now);
}
