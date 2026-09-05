import { describe, it, expect } from "vitest";
import { putCached, putFailure } from "./cache.js";
import { viewFor } from "./view.js";
import { fakeStorage } from "../tests/fake-storage.js";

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

  it("says why a scanned site has no score, once the last view has moved on", async () => {
    const s = fakeStorage();
    await putFailure(s, YT, "noDocsFound");
    // The user has since scanned GitHub, so "no scan yet" would be the third
    // answer this site has given for the same question.
    const ghView = { ok: true, scanId: "gh1", score: 12, findings: [], ts: Date.now(), url: GH };
    expect(await viewFor(s, YT, ghView)).toMatchObject({ ok: false, error: "noDocsFound", url: YT });
  });

  it("prefers a score to the reason there was none", async () => {
    const s = fakeStorage();
    await putFailure(s, YT, "noDocsFound");
    await putCached(s, YT, ytEntry, ytEntry.ts);
    expect(await viewFor(s, YT, null)).toMatchObject({ ok: true, score: 58 });
  });

  it("forgets that reason with the day, like a score", async () => {
    const s = fakeStorage();
    await putFailure(s, YT, "noDocsFound", 1000);
    expect(await viewFor(s, YT, null)).toBeNull();
  });

  it("ignores an expired cache entry", async () => {
    const s = fakeStorage();
    await putCached(s, YT, { ...ytEntry, ts: 1000 }, 1000);
    expect(await viewFor(s, YT, null)).toBeNull();
  });
});
