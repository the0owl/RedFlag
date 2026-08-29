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
