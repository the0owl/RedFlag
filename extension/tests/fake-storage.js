/**
 * chrome.storage.local, near enough for tests: get(key) or get(null) for the
 * whole store, set, and remove — the three the extension actually uses.
 */
export function fakeStorage(data = {}) {
  return {
    data,
    async get(key) { return key == null ? { ...data } : { [key]: data[key] }; },
    async set(obj) { Object.assign(data, obj); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
}
