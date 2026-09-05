import { describe, it, expect, vi, afterEach } from "vitest";
import { parseNdjson, fetchMe } from "./api.js";

describe("parseNdjson", () => {
  it("parses complete lines", () => {
    const text = JSON.stringify({ type: "fallback" }) + "\n" + JSON.stringify({ type: "result", scanId: "s1" }) + "\n";
    expect(parseNdjson(text)).toEqual([{ type: "fallback" }, { type: "result", scanId: "s1" }]);
  });
  it("ignores a trailing partial line", () => {
    const text = JSON.stringify({ type: "fallback" }) + '\n{"type":"res';
    expect(parseNdjson(text)).toEqual([{ type: "fallback" }]);
  });
  it("returns empty for blank input", () => {
    expect(parseNdjson("")).toEqual([]);
  });
});

describe("fetchMe", () => {
  afterEach(() => {
    delete globalThis.fetch;
  });

  const respond = (body, status = 200) => {
    globalThis.fetch = vi.fn(async () => ({ ok: status < 400, status, json: async () => body }));
  };

  it("keeps the plan and drops the account email", async () => {
    // The store listing states that the extension handles no personal
    // information. /api/me answers the website too, and it returns an email, so
    // that claim holds only as long as this boundary keeps dropping it.
    respond({ email: "someone@example.com", isPro: false, unlimited: false, creditsLeft: 3 });
    const plan = await fetchMe();
    expect(plan).toEqual({ isPro: false, unlimited: false, creditsLeft: 3 });
    expect(JSON.stringify(plan)).not.toContain("example.com");
  });

  it("reads signed out as null rather than an error", async () => {
    respond({ error: "unauthenticated" }, 401);
    await expect(fetchMe()).resolves.toBeNull();
  });

  it("throws on a server error, so the caller can keep the last known plan", async () => {
    respond({}, 500);
    await expect(fetchMe()).rejects.toThrow("me 500");
  });
});
