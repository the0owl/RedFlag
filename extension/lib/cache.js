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
