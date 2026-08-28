// The shareable scan card, rendered to PNG by Satori (next/og). One renderer
// serves two callers: the `opengraph-image` route that feeds link previews and
// the `/scan/[id]/image` route a user downloads, so the two can never drift.
//
// Satori constraints worth knowing before editing: it can't read CSS custom
// properties (so the risk colours below are inlined copies of the dark-theme
// --risk-* tokens in globals.css), every element needs an explicit `display`,
// and only a small subset of CSS is supported. No box-shadow blur, no filters.
// Depth comes from layered gradients instead.
//
// The card is intentionally English-only. The vendored Noto Sans has no Arabic
// coverage, so anything drawn from the scan's own localized text (summaries,
// finding titles) would render as tofu on an Arabic scan. Everything on the card
// is therefore either a numeral, a domain, or a label this file owns, and the
// category names come from the English dictionary rather than the scan's locale.

import { ImageResponse } from "next/og";
import { prettyDomain } from "@/lib/utils";
import { riskLevelFromScore } from "@/lib/types";
import type { Finding, RiskLevel, Scan } from "@/lib/types";
import { en } from "@/i18n/dictionaries/en";

export const CARD_SIZE = { width: 1200, height: 630 };

const RISK: Record<RiskLevel, { color: string; rgb: string; label: string }> = {
  low: { color: "hsl(166, 52%, 46%)", rgb: "56, 178, 152", label: "LOW RISK" },
  medium: { color: "hsl(32, 92%, 55%)", rgb: "245, 158, 33", label: "MEDIUM RISK" },
  high: { color: "hsl(358, 78%, 62%)", rgb: "232, 75, 85", label: "HIGH RISK" },
};

const BG = "#0E1014";
const FG = "#F2F4F7";
const MUTED = "#9BA3AE";
const HAIRLINE = "rgba(242, 244, 247, 0.10)";
const TAGLINE = "Read the fine print, instantly.";
const ORDER: RiskLevel[] = ["high", "medium", "low"];

/** English category name for a finding, tolerant of a slug we don't know. */
function categoryName(category: string): string {
  const labels: Record<string, string> = en.categories;
  return labels[category] ?? en.categories.other;
}

// A vendored copy of the font @vercel/og ships. We load it explicitly so the
// card renders with a known weight range (the library's built-in font only
// provides weight 700). `fetch(new URL(...))` is the Edge-runtime asset
// pattern: the bundler emits the .ttf and rewrites the URL to a fetchable one.
//
// This is Edge-only by necessity. On the Node runtime @vercel/og eagerly loads
// its own default font with `path.join` on a file:// URL, which mangles to
// ".\\file:\\C:\\…" and throws on Windows before our `fonts` array is ever
// consulted. See `lib/share-card.ts` for how the scan data reaches this isolate.
async function loadFonts() {
  const data = await fetch(new URL("./og-noto-sans.ttf", import.meta.url)).then(
    (res) => res.arrayBuffer(),
  );
  return [
    { name: "Noto Sans", data, weight: 400 as const, style: "normal" as const },
    { name: "Noto Sans", data, weight: 700 as const, style: "normal" as const },
  ];
}

/** The brand mark, same geometry as `components/brand/logo.tsx`. */
function Brand() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
      <svg width="30" height="30" viewBox="0 0 24 24">
        <path
          d="M7 3.5h11.2c.62 0 .96.72.57 1.2L14.9 9.4a1 1 0 0 0 0 1.25l3.87 4.7c.39.48.05 1.2-.57 1.2H7z"
          fill={RISK.high.color}
        />
        <rect x="4" y="2.5" width="2.6" height="19" rx="1.3" fill={FG} />
      </svg>
      <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>
        ItsFlag AI
      </div>
    </div>
  );
}

function Rule() {
  return <div style={{ display: "flex", height: 1, backgroundColor: HAIRLINE }} />;
}

function Label({ text, color = MUTED }: { text: string; color?: string }) {
  return (
    <div
      style={{ display: "flex", fontSize: 21, letterSpacing: 3, color }}
    >
      {text}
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
            // falloff. A visible hot spot would read as a rendering artifact.
            backgroundImage: `radial-gradient(900px circle at 4% 114%, rgba(${glow}, 0.34) 0%, rgba(${glow}, 0) 64%), radial-gradient(640px circle at 99% -10%, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0) 60%)`,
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
          padding: 56,
          gap: center ? 20 : 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Header: brand on the leading edge, what this is on the trailing one. */
function Header() {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingBottom: 22,
        }}
      >
        <Brand />
        <Label text="TERMS OF SERVICE ANALYSIS" />
      </div>
      <Rule />
    </div>
  );
}

/**
 * Severity meter: one segment per finding, ordered worst first, so the card
 * carries the shape of the result and not only its score. Reads as an
 * instrument scale rather than a chart, and needs no text to be understood.
 */
function Meter({ counts }: { counts: Record<RiskLevel, number> }) {
  const total = ORDER.reduce((sum, level) => sum + counts[level], 0);
  if (total === 0) return null;

  return (
    <div style={{ display: "flex", gap: 4, height: 6 }}>
      {ORDER.flatMap((level) =>
        Array.from({ length: counts[level] }, (_, i) => (
          <div
            key={`${level}-${i}`}
            style={{
              display: "flex",
              width: 30,
              borderRadius: 3,
              backgroundColor: RISK[level].color,
            }}
          />
        )),
      )}
    </div>
  );
}

/**
 * The evidence column. Category names only, pulled from the English dictionary
 * rather than the scan's own text, so an Arabic scan still renders (see the
 * note at the top of this file).
 */
function Evidence({ findings }: { findings: Finding[] }) {
  const shown = findings.slice(0, 4);
  const extra = findings.length - shown.length;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 404,
        gap: 18,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Label text="RED FLAGS" />
        <div
          style={{
            display: "flex",
            fontSize: 26,
            fontWeight: 700,
            color: FG,
          }}
        >
          {findings.length}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {shown.map((finding, i) => (
          <div
            key={i}
            style={{ display: "flex", alignItems: "center", gap: 16 }}
          >
            <div
              style={{
                display: "flex",
                width: 4,
                height: 26,
                borderRadius: 2,
                backgroundColor: RISK[finding.severity].color,
              }}
            />
            <div
              style={{
                display: "flex",
                fontSize: 25,
                color: FG,
                whiteSpace: "nowrap",
                overflow: "hidden",
              }}
            >
              {categoryName(finding.category)}
            </div>
          </div>
        ))}
        {extra > 0 && (
          <div style={{ display: "flex", fontSize: 23, color: MUTED, paddingLeft: 20 }}>
            {`+${extra} more`}
          </div>
        )}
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
  const findings = scan.findings_json?.findings ?? [];
  const counts = findings.reduce(
    (acc, finding) => {
      acc[finding.severity] += 1;
      return acc;
    },
    { low: 0, medium: 0, high: 0 } as Record<RiskLevel, number>,
  );

  return new ImageResponse(
    (
      <Frame glow={risk.rgb}>
        <Header />

        {/* Two columns: the reading on the leading edge, the evidence behind it
            on the trailing one. The old single-column card left the whole right
            half empty, which made a real result look like a failed render. */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 48,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
            <div
              style={{
                display: "flex",
                fontSize: 54,
                fontWeight: 700,
                marginBottom: 26,
                whiteSpace: "nowrap",
                overflow: "hidden",
                maxWidth: 620,
              }}
            >
              {domain}
            </div>

            {/* Score block, anchored by a risk-coloured rule so the numeral sits
                on something instead of floating in the gutter. */}
            <div style={{ display: "flex", alignItems: "stretch", gap: 26 }}>
              <div
                style={{
                  display: "flex",
                  width: 8,
                  borderRadius: 4,
                  backgroundColor: risk.color,
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 20 }}>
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
                      paddingBottom: 14,
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", fontSize: 34, color: MUTED }}>
                      /100
                    </div>
                    <div
                      style={{
                        display: "flex",
                        fontSize: 34,
                        fontWeight: 700,
                        color: risk.color,
                        letterSpacing: 1,
                      }}
                    >
                      {risk.label}
                    </div>
                  </div>
                </div>
                <Meter counts={counts} />
              </div>
            </div>
          </div>

          {findings.length > 0 && <Evidence findings={findings} />}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <Rule />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 22,
            }}
          >
            <div style={{ display: "flex", fontSize: 25, color: MUTED }}>
              {TAGLINE}
            </div>
            <Label text="ITSFLAG.COM" />
          </div>
        </div>
      </Frame>
    ),
    { ...CARD_SIZE, fonts },
  );
}

