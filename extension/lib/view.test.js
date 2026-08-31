import { describe, it, expect } from "vitest";
import { putCached } from "./cache.js";
import { viewFor } from "./view.js";

function fakeStorage() {
  const data = {};
  return {
    data,
    async get(key) { return { [key]: data[key] }; },
    async set(obj) { Object.assign(data, obj); },
  };
}

const YT = "https://www.youtube.com";
const GH = "https://github.com";
const ytEntry = {
  scanId: "yt1", score: 58, summary: "s", findings: [],
  scannedUrl: "https://www.youtube.com/t/terms", ts: Date.now(),
};
const ytView = { ok: true, ...ytEntry, url: YT };

describe("viewFor", () => {
  it("shows the last scan on the site it came from", async () => {
    const s = fakeStorage();
    expect(await viewFor(s, YT, ytView)).toEqual(ytView);
  });

  it("hides it on a different site", async () => {
    const s = fakeStorage();
    expect(await viewFor(s, GH, ytView)).toBeNull();
  });

  it("shows it again on returning to that site", async () => {
    const s = fakeStorage();
    await putCached(s, YT, ytEntry, ytEntry.ts);
    // The user has since scanned GitHub, so the last view belongs to GitHub.
    const ghView = { ok: true, scanId: "gh1", score: 12, findings: [], ts: Date.now(), url: GH };
    const back = await viewFor(s, "https://youtube.com/feed", ghView);
    expect(back).toMatchObject({ ok: true, scanId: "yt1", score: 58 });
  });

  it("keeps a failed attempt on its own site only", async () => {
    const s = fakeStorage();
    const failed = { ok: false, error: "noCredits", url: YT };
    expect(await viewFor(s, YT, failed)).toEqual(failed);
    expect(await viewFor(s, GH, failed)).toBeNull();
  });

  it("prefers the fresh attempt over the site's older cache entry", async () => {
    const s = fakeStorage();
    await putCached(s, YT, ytEntry, ytEntry.ts);
    const failed = { ok: false, error: "network", url: YT };
    expect(await viewFor(s, YT, failed)).toEqual(failed);
  });

  it("has nothing for an unscannable tab, whatever was scanned before", async () => {
    const s = fakeStorage();
    await putCached(s, YT, ytEntry, ytEntry.ts);
    expect(await viewFor(s, null, ytView)).toBeNull();
  });

  it("has nothing for a site that was never scanned", async () => {
    const s = fakeStorage();
    expect(await viewFor(s, GH, null)).toBeNull();
  });

  it("ignores an expired cache entry", async () => {
    const s = fakeStorage();
    await putCached(s, YT, { ...ytEntry, ts: 1000 }, 1000);
    expect(await viewFor(s, YT, null)).toBeNull();
  });
});
