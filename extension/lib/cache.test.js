import { describe, it, expect } from "vitest";
import { domainOf, getCached, putCached, pruneCache, sameSite, MAX_ENTRIES, TTL_MS } from "./cache.js";
import { fakeStorage } from "../tests/fake-storage.js";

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

describe("pruning", () => {
  it("deletes entries it would refuse to serve anyway", async () => {
    const s = fakeStorage();
    const later = TTL_MS + 2000; // a day and a bit after the first scan
    await putCached(s, "https://old.com", entry, 1000);
    await putCached(s, "https://new.com", { ...entry, ts: later }, later);
    // Writing at all is enough to tidy up: storage is capped, and an entry that
    // can never be read again is pure cost.
    expect(Object.keys(s.data)).toEqual(["scan:new.com"]);
  });

  it("leaves anything that is not a scan alone", async () => {
    const s = fakeStorage({ mode: "auto", currentView: { ok: true } });
    await pruneCache(s, 1000);
    expect(s.data).toMatchObject({ mode: "auto", currentView: { ok: true } });
  });

  it("keeps the most recent sites when over the cap", async () => {
    const now = 10_000_000;
    const s = fakeStorage();
    for (let i = 0; i < MAX_ENTRIES + 5; i++) {
      s.data[`scan:site${i}.com`] = { ...entry, ts: now - i * 1000 };
    }
    await pruneCache(s, now);
    const left = Object.keys(s.data);
    expect(left).toHaveLength(MAX_ENTRIES);
    expect(left).toContain("scan:site0.com");
    expect(left).not.toContain(`scan:site${MAX_ENTRIES + 4}.com`);
  });
});
