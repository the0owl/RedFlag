import { describe, it, expect } from "vitest";
import { parseNdjson } from "./api.js";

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
