import { describe, it, expect } from "vitest";
import {
  PREFIX, startScan, markFallback, endScan, progressFor, stepFor, elapsed, touchesScan,
  STEPS, FALLBACK_STEPS, STEP_MS, FALLBACK_STEP_MS, STALE_MS,
} from "./progress.js";
import { fakeStorage } from "../tests/fake-storage.js";

const YT = "https://www.youtube.com";
const EX = "https://example.com";
const running = (s) => Object.keys(s.data).filter((k) => k.startsWith(PREFIX));

describe("one scan per site", () => {
  it("keeps concurrent scans apart, and answers only about the site asked for", async () => {
    const s = fakeStorage();
    expect(await startScan(s, YT, 7, 1000)).toBe(true);
    expect(await startScan(s, EX, 9, 1200)).toBe(true);
    // Two tabs scanning at once: the popup on either one sees its own scan.
    expect(await progressFor(s, YT, 1300)).toMatchObject({ tabId: 7, startedAt: 1000 });
    expect(await progressFor(s, EX, 1300)).toMatchObject({ tabId: 9, startedAt: 1200 });
  });

  it("refuses a second scan of a site already being scanned", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    // A Scan click landing on top of an auto scan must not spend a second credit.
    expect(await startScan(s, "https://youtube.com/feed", 9, 1500)).toBe(false);
    expect(running(s)).toEqual([`${PREFIX}youtube.com`]);
  });

  it("refuses a second scan started inside the same storage round-trip", async () => {
    const s = fakeStorage();
    // Both read "not running" before either has written, so storage alone would
    // let both through — a page finishing as the user clicks Scan.
    const both = await Promise.all([startScan(s, YT, 7, 1000), startScan(s, YT, 7, 1000)]);
    expect(both.filter(Boolean)).toHaveLength(1);
  });

  it("matches a site the way the cache does", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    expect(await progressFor(s, "https://youtube.com/t/terms", 1000)).toBeTruthy();
    expect(await progressFor(s, "https://mail.google.com", 1000)).toBeNull();
  });

  it("has nothing to report for a tab that cannot be scanned", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    expect(await progressFor(s, "chrome://newtab", 1000)).toBeNull();
    expect(await progressFor(s, null, 1000)).toBeNull();
    expect(await startScan(s, "chrome://newtab", 7, 1000)).toBe(false);
  });

  it("ends one scan without touching the other", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    await startScan(s, EX, 9, 1000);
    await endScan(s, "https://youtube.com/watch?v=x", 1400);
    expect(await progressFor(s, YT, 1400)).toBeNull();
    expect(await progressFor(s, EX, 1400)).toBeTruthy();
  });

  it("survives two scans ending at the same moment", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    await startScan(s, EX, 9, 1000);
    // Interleaved reads and writes used to resurrect whichever site was deleted
    // first, stranding it with a loading screen and no scan behind it.
    await Promise.all([endScan(s, YT, 1400), endScan(s, EX, 1400)]);
    expect(running(s)).toEqual([]);
  });

  it("leaves anything that is not a scan alone", async () => {
    const s = fakeStorage({ mode: "auto", "scan:youtube.com": { ts: 1 } });
    await startScan(s, YT, 7, 1000);
    await endScan(s, YT, 1400);
    expect(s.data).toMatchObject({ mode: "auto", "scan:youtube.com": { ts: 1 } });
  });
});

describe("a scan whose worker died", () => {
  it("stops being served, so the popup is not left spinning forever", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    expect(await progressFor(s, YT, 1000 + STALE_MS + 1)).toBeNull();
  });

  it("does not block the site from being scanned again", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    const later = 1000 + STALE_MS + 1;
    expect(await startScan(s, YT, 7, later)).toBe(true);
    expect(await progressFor(s, YT, later)).toMatchObject({ startedAt: later });
  });

  it("is swept out of storage by the next scan that ends", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    const later = 1000 + STALE_MS + 1;
    await startScan(s, EX, 9, later);
    await endScan(s, EX, later);
    expect(running(s)).toEqual([]);
  });
});

describe("touchesScan", () => {
  it("tells a scan change from any other storage write", () => {
    expect(touchesScan({ [`${PREFIX}youtube.com`]: {} })).toBe(true);
    expect(touchesScan({ mode: {}, "scan:youtube.com": {} })).toBe(false);
  });
});

describe("stepFor", () => {
  it("walks the steps on the clock and holds on the last one", () => {
    const entry = { startedAt: 0 };
    expect(stepFor(entry, 0)).toMatchObject({ index: 0, total: STEPS.length });
    expect(stepFor(entry, STEP_MS * 2 + 5).index).toBe(2);
    // A slow scan waits on the last step rather than claiming to be finished.
    expect(stepFor(entry, STEP_MS * 99).index).toBe(STEPS.length - 1);
    expect(stepFor(entry, STEP_MS * 99).step).toBe(STEPS.at(-1));
  });

  it("re-times from the switch to the backup model, and says so", () => {
    const entry = { startedAt: 0, fallback: true, fallbackAt: 10_000 };
    const at = stepFor(entry, 10_000 + FALLBACK_STEP_MS + 5);
    expect(at).toMatchObject({ index: 1, total: FALLBACK_STEPS.length, fallback: true });
    expect(at.step).toBe(FALLBACK_STEPS[1]);
  });

  it("never reads before the first step", () => {
    // Clocks disagree between the worker and the popup; a step of -1 must not.
    expect(stepFor({ startedAt: 5000 }, 1000).index).toBe(0);
  });
});

describe("markFallback", () => {
  it("records the switch on the scan it belongs to", async () => {
    const s = fakeStorage();
    await startScan(s, YT, 7, 1000);
    await markFallback(s, YT, 4000);
    expect(await progressFor(s, YT, 4000)).toMatchObject({ fallback: true, fallbackAt: 4000 });
  });

  it("ignores a scan that is already over", async () => {
    const s = fakeStorage();
    await markFallback(s, YT, 4000);
    expect(await progressFor(s, YT, 4000)).toBeNull();
  });
});

describe("elapsed", () => {
  it("counts in m:ss", () => {
    expect(elapsed(0)).toBe("0:00");
    expect(elapsed(7400)).toBe("0:07");
    expect(elapsed(83_000)).toBe("1:23");
    expect(elapsed(-5)).toBe("0:00");
  });
});
