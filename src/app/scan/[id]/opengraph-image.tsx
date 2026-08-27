import { ImageResponse } from "next/og";
import { getDb } from "@/lib/db";
import { prettyDomain } from "@/lib/utils";
import { riskLevelFromScore } from "@/lib/types";

// Runs on the Edge runtime — the idiomatic target for OG image generation, and
// it also sidesteps a @vercel/og bug: the library's Node build loads its default
// font with `path.join` on a file:// URL, which mangles to ".\\file:\\C:\\…" on
// Windows and 500s in local dev. The Edge build loads that font via
// `fetch(new URL(...))` instead, which resolves correctly on every platform.
export const runtime = "edge";
export const dynamic = "force-dynamic";

export const alt = "RedFlag AI scan result";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Risk colours mirror the light-theme --risk-* tokens in globals.css, inlined
// because Satori (next/og) can't read CSS custom properties. Labels stay in
// English: the bundled font has no Arabic glyphs, so the localized wording
// rides in the page's meta title/description instead.
const RISK = {
  low: { color: "hsl(142, 68%, 40%)", label: "LOW RISK" },
  medium: { color: "hsl(38, 92%, 46%)", label: "MEDIUM RISK" },
  high: { color: "hsl(0, 74%, 50%)", label: "HIGH RISK" },
} as const;

const BG = "#0B0B0F";
const FG = "#FAFAFA";
const MUTED = "#9CA3AF";

// A vendored copy of the font @vercel/og ships. We load it explicitly so the
// card renders with a known weight range (the library's built-in font only
// provides weight 700). `fetch(new URL(...))` is the Edge-runtime asset
// pattern — the bundler emits the .ttf and rewrites the URL to a fetchable one.
async function loadFonts() {
  const data = await fetch(
    new URL("./og-noto-sans.ttf", import.meta.url),
  ).then((res) => res.arrayBuffer());
  return [
    { name: "Noto Sans", data, weight: 400 as const, style: "normal" as const },
    { name: "Noto Sans", data, weight: 700 as const, style: "normal" as const },
  ];
}

function Brand() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          backgroundColor: "#EF4444",
          display: "flex",
        }}
      />
      <div style={{ fontSize: 34, fontWeight: 700 }}>RedFlag AI</div>
    </div>
  );
}

export default async function OgImage({
  params,
}: {
  params: { id: string };
}) {
  const scan = await getDb().getScanById(params.id);
  const fonts = await loadFonts();

  const frame = {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column" as const,
    justifyContent: "space-between" as const,
    backgroundColor: BG,
    color: FG,
    padding: 72,
    fontFamily: "Noto Sans",
  };

  if (!scan) {
    return new ImageResponse(
      (
        <div style={{ ...frame, justifyContent: "center", gap: 20 }}>
          <Brand />
          <div style={{ fontSize: 30, color: MUTED }}>
            Read the fine print, instantly.
          </div>
        </div>
      ),
      { ...size, fonts },
    );
  }

  const score = scan.toxicity_score;
  const risk = RISK[riskLevelFromScore(score)];
  const domain = prettyDomain(scan.base_url) || scan.base_url;

  return new ImageResponse(
    (
      <div style={frame}>
        <Brand />

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 30,
              color: MUTED,
              marginBottom: 8,
            }}
          >
            Terms of Service analysis
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 68,
              fontWeight: 700,
              marginBottom: 28,
              whiteSpace: "nowrap",
              overflow: "hidden",
              maxWidth: 1056,
            }}
          >
            {domain}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 28 }}>
            <div
              style={{
                display: "flex",
                fontSize: 150,
                fontWeight: 700,
                lineHeight: 1,
                color: risk.color,
              }}
            >
              {score}
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                paddingBottom: 20,
                gap: 8,
              }}
            >
              <div style={{ display: "flex", fontSize: 40, color: MUTED }}>
                /100
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 40,
                  fontWeight: 700,
                  color: risk.color,
                  letterSpacing: 1,
                }}
              >
                {risk.label}
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 28, color: MUTED }}>
          Read the fine print, instantly.
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
