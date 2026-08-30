# Social templates

Seven SVG templates at exact platform pixel sizes. Every editable string is
marked with a `[BRACKETED]` comment in the file — open in any text editor,
Figma, Illustrator or Inkscape.

| File | Size | Cut | Use |
| --- | --- | --- | --- |
| `og-default-1200x630.svg` | 1200 × 630 | dark | `og:image` / `twitter:image` fallback |
| `header-x-1500x500.svg` | 1500 × 500 | dark | X / Twitter profile header |
| `banner-linkedin-1584x396.svg` | 1584 × 396 | paper | LinkedIn page banner |
| `post-score-card-1080x1080.svg` | 1080 × 1080 | dark | Scan result post |
| `post-statement-1080x1080.svg` | 1080 × 1080 | paper | Clause / statement post |
| `story-1080x1920.svg` | 1080 × 1920 | dark | Story, reel cover |
| `avatar-1000x1000.svg` | 1000 × 1000 | ink | Profile picture, all platforms |

## Before you export

**Delete the guide layers.** Three templates carry dashed red guides that must
not ship:

- `story-1080x1920.svg` — the two horizontal safe-area lines at y 260 / 1660
- `header-x-1500x500.svg` — the avatar keep-out circle, bottom-left
- `banner-linkedin-1584x396.svg` — the logo keep-out box and mobile crop lines
- `avatar-1000x1000.svg` — the circular crop guide

Each is a single `<g>` or element with a `delete before export` comment.

## Editing the score card

Three values move together. Change all three or the card lies:

1. `[SCORE]` number — the `<text>` reading `82`
2. The arc `stroke-dasharray` — `dash = score / 100 × 942.48`
   (942.48 = 2πr for r = 150)
3. The colour, in both the arc stroke and the `[BAND]` chip fill:

| Score | Band | Colour |
| --- | --- | --- |
| 0–33 | `LOW RISK` | `#38B296` |
| 34–66 | `MEDIUM RISK` | `#F69323` |
| 67–100 | `HIGH RISK` | `#EA5358` |

Example, score 45: `dash = 45 / 100 × 942.48 = 424.1`, colour `#F69323`.

## Fonts

The templates reference **Geist**, **Geist Mono** and **IBM Plex Sans Arabic**
by name with system fallbacks. If they aren't installed, text renders in the
fallback — fine for a preview, wrong for a shipped asset. Install the three
faces before exporting, or open the SVG in a browser (which will use whatever
is installed) rather than trusting a design tool's substitution.

Text is live, not outlined, on purpose: these are templates. Outline the text
only in a final export destined for a printer.

## Exporting to PNG

Browser (no tooling, exact pixels):

```bash
python -m http.server 4310 --directory brand
```

Open `http://localhost:4310/social/<file>.svg`, then screenshot at 1× — or use
any SVG-to-PNG converter at scale 1. The viewBox already equals the target
pixel size, so no scaling maths is needed.

## RTL gotcha

Right-aligning Arabic in SVG needs `direction="rtl"` with
`text-anchor="start"`. In RTL, `text-anchor="end"` anchors the **left** edge
and the text runs off to the right. This is the single most common way these
templates break.
