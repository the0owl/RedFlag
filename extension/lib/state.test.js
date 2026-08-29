import { describe, it, expect } from "vitest";
import { decideAction, getMode, setMode, DEFAULT_MODE } from "./state.js";

function fakeStorage(init = {}) {
  const data = { ...init };
  return { async get(k) { return { [k]: data[k] }; }, async set(o) { Object.assign(data, o); } };
}

describe("decideAction", () => {
  it("manual + cached shows cached", () => { expect(decideAction({ mode: "manual", isPro: true, cached: true })).toBe("show-cached"); });
  it("manual + no cache is idle", () => { expect(decideAction({ mode: "manual", isPro: true, cached: false })).toBe("idle"); });
  it("auto + cached shows cached", () => { expect(decideAction({ mode: "auto", isPro: false, cached: true })).toBe("show-cached"); });
  it("auto pro no cache scans", () => { expect(decideAction({ mode: "auto", isPro: true, cached: false })).toBe("scan"); });
  it("auto free no cache prompts", () => { expect(decideAction({ mode: "auto", isPro: false, cached: false })).toBe("prompt"); });
});

describe("mode persistence", () => {
  it("defaults to manual", async () => { expect(await getMode(fakeStorage())).toBe(DEFAULT_MODE); });
  it("round-trips", async () => { const s = fakeStorage(); await setMode(s, "auto"); expect(await getMode(s)).toBe("auto"); });
});
