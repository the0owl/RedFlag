# ItsFlag AI — Brand Kit

System **"Evidence"** · v1.0 · itsflag.com

> One chroma, one meaning. Red is the flag — it is the brand mark *and* the
> high-severity finding, and it is used for nothing else.

Open [`index.html`](index.html) for the contact sheet, or:

```bash
python -m http.server 4310 --directory brand
```

## Contents

| Path | What |
| --- | --- |
| [BRAND-GUIDELINES.md](BRAND-GUIDELINES.md) | The rules — strategy, mark, colour, type, voice, do/don't |
| [overview/brand-board.svg](overview/brand-board.svg) | 3 × 3 system board, one image |
| `logo/` | SVG masters, PNG cuts at 128/48/16, construction sheet |
| `colors/` | `palette.json`, `palette.css`, `palette.svg` |
| `type/typography.svg` | Specimen: Geist Sans · IBM Plex Sans Arabic · Geist Mono |
| `social/` | Seven templates at exact platform sizes — see [social/README.md](social/README.md) |

## Logo files

| | 128 | 48 | 16 |
| --- | --- | --- | --- |
| **Tile** (ink square — use when the background is out of your control) | `logo/itsflag-icon-128.png` | `logo/itsflag-icon-48.png` | `logo/itsflag-icon-16.png` |
| **Mark** (transparent, light grounds) | `logo/itsflag-mark-128.png` | `logo/itsflag-mark-48.png` | `logo/itsflag-mark-16.png` |
| **Mark** (transparent, dark grounds) | `logo/itsflag-mark-on-dark-128.png` | `-48.png` | `-16.png` |

Vector masters: `itsflag-mark.svg`, `itsflag-logo-horizontal.svg`,
`itsflag-logo-stacked.svg`, `favicon.svg`, plus one-colour ink and white cuts.

The 16px files are a **separate drawing**, not a scaled master — 2-pixel staff,
shallower swallowtail. Regenerate every PNG from the geometry with:

```bash
python brand/logo/export-png.py
```

## Wiring it into the product

The kit mirrors what already ships in the app; nothing here has been applied
automatically.

- **Colours** — source of truth is `src/app/globals.css`. `colors/palette.css`
  is the portable hex copy for anything outside Next.js (email, docs, the
  extension's `popup.css`).
- **Mark** — the React component is `src/components/brand/logo.tsx`; it reads
  `hsl(var(--brand))`, so it already tracks the palette. The vector files here
  match its geometry, refined onto the 32-unit grid.
- **Extension icons** — to adopt the tile cut:

```bash
cp brand/logo/itsflag-icon-16.png extension/icons/icon16.png && cp brand/logo/itsflag-icon-48.png extension/icons/icon48.png && cp brand/logo/itsflag-icon-128.png extension/icons/icon128.png
```

- **Favicon** — `logo/favicon.svg` plus `itsflag-icon-16.png` into `src/app/`
  (Next picks up `icon.svg` / `favicon.ico` conventions).
