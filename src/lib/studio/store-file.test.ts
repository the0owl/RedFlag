import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileStudioStore } from "./store-file";
import type { ContentPack } from "./pack";

let root: string;
let store: FileStudioStore;

const pack: ContentPack = {
  slug: "2026-08-31-test",
  createdAt: "2026-08-31T10:00:00.000Z",
  brief: "test",
  locale: "en",
  factPackId: "fp_1",
  facts: [],
  items: [
    {
      platform: "x",
      template: "x-card",
      cut: "dark",
      caption: "hello",
      hashtags: [],
      altText: "a card",
      slides: [{ index: 0, headline: "hello", factIds: [] }],
      plate: null,
      typeScale: 1,
    },
  ],
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "studio-"));
  store = new FileStudioStore(root);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("FileStudioStore", () => {
  it("returns an empty list before anything is saved", async () => {
    expect(await store.listPacks()).toEqual([]);
  });

  it("saves and reads a pack back", async () => {
    await store.savePack(pack);
    expect(await store.getPack("2026-08-31-test")).toEqual(pack);
  });

  it("summarises saved packs, newest first", async () => {
    await store.savePack(pack);
    await store.savePack({
      ...pack,
      slug: "2026-09-01-later",
      createdAt: "2026-09-01T10:00:00.000Z",
    });
    const list = await store.listPacks();
    expect(list.map((p) => p.slug)).toEqual([
      "2026-09-01-later",
      "2026-08-31-test",
    ]);
    expect(list[0].itemCount).toBe(1);
  });

  it("returns null for a missing pack", async () => {
    expect(await store.getPack("nope")).toBeNull();
  });

  it("deletes a pack", async () => {
    await store.savePack(pack);
    await store.deletePack(pack.slug);
    expect(await store.getPack(pack.slug)).toBeNull();
  });

  it("round-trips an asset", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const url = await store.putAsset(pack.slug, "plate-0.png", bytes);
    expect(url).toBe("/studio/asset/2026-08-31-test/plate-0.png");
    const read = await store.readAsset(pack.slug, "plate-0.png");
    expect(read?.mime).toBe("image/png");
    expect(Array.from(read!.bytes)).toEqual(Array.from(bytes));
  });

  it("refuses a slug or asset name containing a path separator", async () => {
    await expect(store.getPack("../secrets")).rejects.toThrow(/invalid/i);
    await expect(
      store.readAsset(pack.slug, "../../.env.local"),
    ).rejects.toThrow(/invalid/i);
  });
});
