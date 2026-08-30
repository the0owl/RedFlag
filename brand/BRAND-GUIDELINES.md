# ItsFlag AI — Brand Guidelines

**System name:** Evidence · **Version:** 1.0 · **Domain:** itsflag.com

---

## 1. What the brand is

ItsFlag AI reads a website's Terms of Service or Privacy Policy and returns
what a normal person actually needs to know: a plain-language summary, a
**0–100 toxicity score**, and per-clause findings — in **English or Arabic**,
with full RTL.

| | |
| --- | --- |
| **Category** | Consumer legal-transparency tool |
| **Audience** | People about to click "I agree" — plus journalists, researchers and privacy-minded developers |
| **Job** | Turn 40 pages of legalese into one number and a short list of traps |
| **Promise** | Read the fine print, instantly. |
| **Core metaphor** | The raised flag — evidence found and pointed at |
| **Position** | Not a lawyer. Not a scare machine. A reader that doesn't get bored. |
| **Tone** | Calm, factual, specific. Prosecutorial, never hysterical. |

**Avoid:** legal-authority theatre (gavels, scales, columns, wax seals),
generic AI iconography (sparkles, orbs, neural meshes), fear imagery (sirens,
skulls, hazard tape), and startup gradients.

---

## 2. The mark

An **ink staff** carrying a **Flag Red pennant** with a swallowtail cut.

The idea is a single move: something was found, and it has been flagged. The
staff is ink because the staff is the tool; the pennant is red because red is
the finding. The same red the mark is drawn in is the red the product uses for
a high-severity clause — the logo *is* the severity scale's top rung.

### Geometry

Drawn on a **32 × 32 unit grid**. See
[itsflag-logo-construction.svg](logo/itsflag-logo-construction.svg).

| Part | Spec |
| --- | --- |
| Staff | 3.4u wide × 26u tall, fully rounded caps (r = 1.7u), Ink |
| Pennant | 16.6u × 16.4u, top-weighted (a flag flies at the top of the staff) |
| Swallowtail | 5u deep, apex softened with a quadratic curve, Flag Red |
| Clear space | One staff width (3.4u) on all four sides — minimum, not target |

### Variants

| File | Use |
| --- | --- |
| [itsflag-mark.svg](logo/itsflag-mark.svg) | Default, light grounds |
| [itsflag-mark-on-dark.svg](logo/itsflag-mark-on-dark.svg) | Dark grounds — paper staff, lifted red |
| [itsflag-mark-mono-ink.svg](logo/itsflag-mark-mono-ink.svg) | Single-ink print, engraving, embossing |
| [itsflag-mark-mono-white.svg](logo/itsflag-mark-mono-white.svg) | Knockout on ink, photography, or Flag Red |
| [itsflag-logo-horizontal.svg](logo/itsflag-logo-horizontal.svg) | Default lockup — navbars, headers, email |
| [itsflag-logo-stacked.svg](logo/itsflag-logo-stacked.svg) | Square-ish space — splash, print covers, avatars |
| [favicon.svg](logo/favicon.svg) | Small-size cut, ≤ 20px |

### Sizes

| Size | What to ship |
| --- | --- |
| **128 px** | `itsflag-icon-128.png` (extension / app tile) or `itsflag-mark-128.png` (transparent) |
| **48 px** | `itsflag-icon-48.png` / `itsflag-mark-48.png` |
| **16 px** | `itsflag-icon-16.png` / `itsflag-mark-16.png` — **redrawn**, not scaled |

The 16px cut is a different drawing: the staff is snapped to exactly 2 device
pixels and the swallowtail is shallower. Scaling the master to 16px turns the
notch to mush. `brand/logo/export-png.py` regenerates all nine PNGs from the
geometry definition — edit that file, never the PNGs.

Prefer the **tile** (`itsflag-icon-*.png`) anywhere the background is out of
your control — browser toolbars, OS docks, app stores. A bare ink staff
disappears on a dark toolbar.

### Misuse

Do not: recolour the pennant anything but Flag Red · put the staff in red ·
add a gradient, glow, bevel or shadow to the mark · rotate it · stretch it ·
outline it · fill the swallowtail · put the mark inside a red circle · redraw
the wordmark in another typeface · translate the wordmark (it stays Latin
"ItsFlag" in Arabic layouts) · pair the mark with a second logo inside the
clear-space frame.

---

## 3. Colour

Full values: [palette.json](colors/palette.json) ·
[palette.css](colors/palette.css) · sheet: [palette.svg](colors/palette.svg).
The app's source of truth is `src/app/globals.css` — if it disagrees with these
files, it wins.

### The rule that governs everything

> **One chroma, one meaning. Red is the flag.**

Flag Red is the brand mark **and** the high-severity finding, and it is used
for nothing else. That is why the primary button is **ink, not red**: a button
must never read as a warning. If something on screen is red and it is neither
the mark nor a high finding, remove the red.

### Core

| Name | Hex | HSL | Role |
| --- | --- | --- | --- |
| **Flag Red** | `#C32228` | `358 70% 45%` | Brand mark + high risk |
| **Ink** | `#171A21` | `220 18% 11%` | Text, staff, primary action |
| **Paper** | `#FCFCFD` | `210 20% 99%` | Page ground |

Neither near-black nor near-white is pure: cards are `#FFFFFF`, so they lift
off the paper without a border.

### Severity — toxicity score 0–100

Bands are fixed in `src/lib/types.ts`. Anywhere the scale is drawn, these are
the numbers.

| Band | Name | Light | Dark |
| --- | --- | --- | --- |
| **0–33** low | Verified Teal | `#207967` | `#38B296` |
| **34–66** medium | Signal Amber | `#BA6108` | `#F69323` |
| **67–100** high | Flag Red | `#C32228` | `#EA5358` |

Every severity value is darkened past stock Tailwind so **white text on a
filled chip clears WCAG AA**. Flag Red on white is 5.9:1.

### Neutrals

| | Light | Dark |
| --- | --- | --- |
| Ground | `#FCFCFD` | `#0F1115` |
| Card | `#FFFFFF` | `#151719` |
| Muted fill | `#F0F2F4` | `#222630` |
| Hairline | `#DFE2E7` | `#292C32` |
| Subtext | `#616875` | `#9CA3B0` |
| Text | `#171A21` | `#F3F5F6` |

**Never introduce a fourth chroma.** Teal, amber and red are the entire
vocabulary. No gradients on the mark. Shadows are tinted to the ink hue, never
pure black, and are reserved for things that genuinely float (menus, dialogs,
toasts).

---

## 4. Typography

Specimen: [typography.svg](type/typography.svg)

| Role | Face | Notes |
| --- | --- | --- |
| Latin | **Geist Sans** | 400 body, 500 UI, 600 headlines |
| Arabic | **IBM Plex Sans Arabic** | 300–700, covers Latin + Arabic-Indic digits |
| Numbers & codes | **Geist Mono** | tabular figures (`tnum`), `ss01` |

**Mono is not decoration.** Anything a reader compares to another value gets
the mono face: scores, domains, severity labels, section numbers, commands.
Prose is never mono.

The app exposes **one** sans token: `--font-sans` points at Geist on Latin
pages and re-points at Plex Arabic on Arabic pages. `--font-mono` stays Geist
Mono in both locales, because it only ever renders digits, domains and codes.

Headlines are weight 600 with negative tracking (−0.02em to −0.035em); the
bigger the type, the tighter. Body is 400 at tracking 0. Never track out body
text.

---

## 5. Layout and geometry

**One radius scale, no exceptions:** controls (buttons, inputs) **8px** ·
surfaces (cards, panels) **10px** · chips and badges **full pill**.

**Hairline rules over boxes.** Group things with a 1px rule that fades at both
ends (`.rule-x` in the app) rather than wrapping them in a bordered card. The
page should read as a ruled sheet, not a table of boxes.

**Grid furniture.** Brand boards and social templates carry a low-opacity
40px grid, mono section labels (`01 — CONSTRUCTION`), and a footer rail with
`ITSFLAG.COM`. Keep it at 4–5% opacity: it should be felt, not read.

Density is low. One idea per panel, generous negative space, and one accent
per composition.

---

## 6. Bilingual and RTL

- Layouts mirror completely under `dir="rtl"`. Use logical CSS properties
  (`margin-inline-start`, not `margin-left`).
- The **wordmark stays Latin** in both locales.
- In SVG, right-aligning Arabic means `direction="rtl"` with
  `text-anchor="start"` — in RTL, `end` anchors the *left* edge. Getting this
  backwards is the most common bug in these templates.
- Numbers are Western digits in both locales (the score is a number, not a
  word), set in Geist Mono.
- Never machine-translate the wordmark, the severity band names, or a tagline.
  Arabic copy is written, not converted.

---

## 7. Voice

Short sentences. Concrete nouns. The finding, then the consequence.

**Say:** "They can change the terms at any time, without telling you." ·
"Your data is shared with 41 named partners." · "Deletion requests are
honoured within 30 days." · "14 clauses flagged · 4 high severity."

**Don't say:** "This website may potentially engage in practices that could be
considered unfavourable." · "🚨 SHOCKING things hidden in TikTok's terms!" ·
"Leverage AI-powered insights to optimise your legal risk posture."

Approved taglines: **Read the fine print, instantly.** · **Nobody reads the
terms. We do.** · **One number. Every clause.**

We never state that a clause is illegal, never name a company as a
wrongdoer beyond quoting its own document, and never promise legal advice. The
product reports what the document says.

---

## 8. Applications

| Surface | Asset |
| --- | --- |
| Link previews (og:image, twitter:image) | [og-default-1200x630.svg](social/og-default-1200x630.svg) — the app also generates per-scan cards from `src/app/opengraph-image.tsx` |
| X / Twitter header | [header-x-1500x500.svg](social/header-x-1500x500.svg) |
| LinkedIn banner | [banner-linkedin-1584x396.svg](social/banner-linkedin-1584x396.svg) |
| Feed post — result | [post-score-card-1080x1080.svg](social/post-score-card-1080x1080.svg) |
| Feed post — statement | [post-statement-1080x1080.svg](social/post-statement-1080x1080.svg) |
| Story / reel cover | [story-1080x1920.svg](social/story-1080x1920.svg) |
| Avatar (all platforms) | [avatar-1000x1000.svg](social/avatar-1000x1000.svg) |
| Chrome extension icons | `logo/itsflag-icon-{16,48,128}.png` |
| Favicon | [favicon.svg](logo/favicon.svg) + `itsflag-icon-16.png` |

**Feed rhythm:** alternate the dark cut and the paper cut. A grid of nine dark
posts reads as one dark rectangle. The score card is the highest-value format
because it is the product's actual output, not an advert for it.

**One red word per card.** Two reds and neither means anything.

---

## 9. Do / don't

| Do | Don't |
| --- | --- |
| Let the score be the hero | Surround it with decoration |
| Use red for the mark and high findings only | Use red for buttons, links, or emphasis |
| Redraw the mark for 16px | Scale the master down |
| Keep one accent per composition | Stack teal, amber and red for variety |
| Set every compared value in mono | Set prose in mono |
| Quote the clause | Editorialise the company |
| Alternate light and dark posts | Ship nine dark posts in a row |

---

## 10. Files

```
brand/
├── index.html                  contact sheet — open this first
├── BRAND-GUIDELINES.md         this document
├── overview/brand-board.svg    3 × 3 system board
├── logo/                       SVG masters, PNG cuts, export-png.py
├── colors/                     palette.json · palette.css · palette.svg
├── type/typography.svg         specimen and rules
└── social/                     seven templates + export notes
```

Preview everything at once:

```bash
python -m http.server 4310 --directory brand
```

Regenerate the raster logo cuts:

```bash
python brand/logo/export-png.py
```
