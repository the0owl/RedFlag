import { describe, it, expect } from "vitest";
import { domainOf, getCached, putCached, sameSite } from "./cache.js";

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

describe("sameSite", () => {
  it("ignores www, case, and path", () => {
    expect(sameSite("https://www.youtube.com/t/terms", "https://youtube.com")).toBe(true);
    expect(sameSite("https://YouTube.com", "https://youtube.com/")).toBe(true);
  });
  it("separates different sites", () => {
    expect(sameSite("https://youtube.com", "https://google.com")).toBe(false);
    expect(sameSite("https://mail.google.com", "https://google.com")).toBe(false);
  });
  it("matches nothing when either side is missing or unscannable", () => {
    expect(sameSite(null, "https://youtube.com")).toBe(false);
    expect(sameSite("https://youtube.com", undefined)).toBe(false);
    expect(sameSite("chrome://newtab", "chrome://newtab")).toBe(false);
    expect(sameSite("not a url", "https://youtube.com")).toBe(false);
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
