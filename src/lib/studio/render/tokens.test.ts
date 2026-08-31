import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CUTS, RADIUS, bandColor, fontMono } from "./tokens";

const palette = JSON.parse(
  readFileSync("brand/colors/palette.json", "utf8"),
) as any;

describe("tokens", () => {
  it("matches the brand palette for the paper cut", () => {
    expect(CUTS.paper.bg).toBe(palette.light.background.hex);
    expect(CUTS.paper.fg).toBe(palette.light.foreground.hex);
    expect(CUTS.paper.card).toBe(palette.light.card.hex);
    expect(CUTS.paper.muted).toBe(palette.light.muted.hex);
    expect(CUTS.paper.hairline).toBe(palette.light.border.hex);
    expect(CUTS.paper.subtext).toBe(palette.light["muted-foreground"].hex);
    expect(CUTS.paper.brand).toBe(palette.light.brand.hex);
  });

  it("matches the brand palette for the dark cut", () => {
    expect(CUTS.dark.bg).toBe(palette.dark.background.hex);
    expect(CUTS.dark.fg).toBe(palette.dark.foreground.hex);
    expect(CUTS.dark.brand).toBe(palette.dark.brand.hex);
  });

  it("matches the severity bands in both cuts", () => {
    expect(CUTS.paper.low).toBe(palette.severity.low.light.hex);
    expect(CUTS.paper.medium).toBe(palette.severity.medium.light.hex);
    expect(CUTS.paper.high).toBe(palette.severity.high.light.hex);
    expect(CUTS.dark.low).toBe(palette.severity.low.dark.hex);
    expect(CUTS.dark.medium).toBe(palette.severity.medium.dark.hex);
    expect(CUTS.dark.high).toBe(palette.severity.high.dark.hex);
  });

  it("says red is both the brand and the high band", () => {
    expect(CUTS.paper.high).toBe(CUTS.paper.brand);
    expect(CUTS.dark.high).toBe(CUTS.dark.brand);
  });

  it("picks a band colour from a score using the shared thresholds", () => {
    expect(bandColor(12, "dark")).toBe(CUTS.dark.low);
    expect(bandColor(33, "dark")).toBe(CUTS.dark.low);
    expect(bandColor(34, "dark")).toBe(CUTS.dark.medium);
    expect(bandColor(66, "dark")).toBe(CUTS.dark.medium);
    expect(bandColor(67, "dark")).toBe(CUTS.dark.high);
    expect(bandColor(100, "dark")).toBe(CUTS.dark.high);
  });

  it("uses one radius scale", () => {
    expect(RADIUS).toEqual({ control: 8, surface: 10 });
  });

  it("builds a canvas font string", () => {
    expect(fontMono(500, 72)).toBe('500 72px "Geist Mono", monospace');
  });
});
