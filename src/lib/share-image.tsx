// The shareable scan card, rendered to PNG by Satori (next/og). One renderer
// serves two callers — the `opengraph-image` route that feeds link previews and
// the `/scan/[id]/image` route a user downloads — so the two can never drift.
//
// Satori constraints worth knowing before editing: it can't read CSS custom
// properties (so the risk colours below are inlined copies of the light-theme
// --risk-* tokens in globals.css), every element needs an explicit `display`,
// and only a small subset of CSS is supported — no box-shadow blur, no filters.
// Depth comes from layered gradients instead.

import { ImageResponse } from "next/og";
import { prettyDomain } from "@/lib/utils";
import { riskLevelFromScore } from "@/lib/types";
import type { Scan } from "@/lib/types";

export const CARD_SIZE = { width: 1200, height: 630 };

const RISK = {
  low: { color: "hsl(142, 68%, 40%)", rgb: "34, 197, 94", label: "LOW RISK" },
  medium: { color: "hsl(38, 92%, 46%)", rgb: "245, 158, 11", label: "MEDIUM RISK" },
  high: { color: "hsl(0, 74%, 50%)", rgb: "239, 68, 68", label: "HIGH RISK" },
} as const;

const BG = "#0B0B0F";
const FG = "#FAFAFA";
const MUTED = "#9CA3AF";
const HAIRLINE = "rgba(250, 250, 250, 0.10)";
const TAGLINE = "Read the fine print, instantly.";

// A vendored copy of the font @vercel/og ships. We load it explicitly so the
// card renders with a known weight range (the library's built-in font only
// provides weight 700). `fetch(new URL(...))` is the Edge-runtime asset
// pattern — the bundler emits the .ttf and rewrites the URL to a fetchable one.
async function loadFonts() {
  const data = await fetch(new URL("./og-noto-sans.ttf", import.meta.url)).then(
    (res) => res.arrayBuffer(),
  );
  return [
    { name: "Noto Sans", data, weight: 400 as const, style: "normal" as const },
    { name: "Noto Sans", data, weight: 700 as const, style: "normal" as const },
  ];
}

function Brand() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <div
        style={{
          display: "flex",
          width: 38,
          height: 38,
          borderRadius: 10,
          backgroundImage: "linear-gradient(135deg, #F87171, #DC2626)",
        }}
      />
      <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>
        RedFlag AI
      </div>
    </div>
  );
}

function Frame({
  children,
  glow,
  center,
}: {
  children: React.ReactNode;
  /** `r, g, b` triple of the risk colour used for the ambient wash. */
  glow?: string;
  center?: boolean;
}) {
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        backgroundColor: BG,
        color: FG,
        fontFamily: "Noto Sans",
      }}
    >
      {/* Ambient wash: a wide risk-tinted bloom low-left, plus a cool highlight
          top-right to keep the flat background from reading as dead space. */}
      {glow && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: CARD_SIZE.width,
            height: CARD_SIZE.height,
            display: "flex",
            // The bloom's centre sits off-canvas so the card catches only its
            // falloff — a visible hot spot would read as a rendering artifact.
            backgroundImage: `radial-gradient(900px circle at 6% 112%, rgba(${glow}, 0.38) 0%, rgba(${glow}, 0) 66%), radial-gradient(620px circle at 98% -8%, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0) 62%)`,
          }}
        />
      )}
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: center ? "center" : "space-between",
          alignItems: center ? "center" : "stretch",
          width: "100%",
          height: "100%",
          padding: 68,
          gap: center ? 20 : 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Header: brand on the left, what this is on the right, hairline beneath. */
function Header() {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingBottom: 24,
        }}
      >
        <Brand />
        <div
          style={{
            display: "flex",
            fontSize: 24,
            color: MUTED,
            letterSpacing: 2,
          }}
        >
          TERMS OF SERVICE ANALYSIS
        </div>
      </div>
      <div style={{ display: "flex", height: 1, backgroundColor: HAIRLINE }} />
    </div>
  );
}

function Footer() {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", height: 1, backgroundColor: HAIRLINE }} />
      <div
        style={{
          display: "flex",
          paddingTop: 24,
          fontSize: 26,
          color: MUTED,
        }}
      >
        {TAGLINE}
      </div>
    </div>
  );
}

/**
 * Render the card for a scan, or a brand-only fallback when `scan` is null (a
 * deleted or mistyped id still needs to return an image, not a 500).
 */
export async function scanCardImage(scan: Scan | null): Promise<ImageResponse> {
  const fonts = await loadFonts();

  if (!scan) {
    return new ImageResponse(
      (
        <Frame center>
          <Brand />
          <div style={{ display: "flex", fontSize: 30, color: MUTED }}>
            {TAGLINE}
          </div>
        </Frame>
      ),
      { ...CARD_SIZE, fonts },
    );
  }

  const score = scan.toxicity_score;
  const risk = RISK[riskLevelFromScore(score)];
  const domain = prettyDomain(scan.base_url) || scan.base_url;

  return new ImageResponse(
    (
      <Frame glow={risk.rgb}>
        <Header />

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 64,
              fontWeight: 700,
              marginBottom: 30,
              whiteSpace: "nowrap",
              overflow: "hidden",
              maxWidth: 1064,
            }}
          >
            {domain}
          </div>

          {/* Score block, anchored by a risk-coloured rule so the numeral sits
              on something instead of floating in the gutter. */}
          <div style={{ display: "flex", alignItems: "stretch", gap: 30 }}>
            <div
              style={{
                display: "flex",
                width: 8,
                borderRadius: 4,
                backgroundColor: risk.color,
              }}
            />
            <div style={{ display: "flex", alignItems: "flex-end", gap: 22 }}>
              <div
                style={{
                  display: "flex",
                  fontSize: 152,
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
                  paddingBottom: 16,
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", fontSize: 38, color: MUTED }}>
                  /100
                </div>
                <div
                  style={{
                    display: "flex",
                    fontSize: 38,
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
        </div>

        <Footer />
      </Frame>
    ),
    { ...CARD_SIZE, fonts },
  );
}
