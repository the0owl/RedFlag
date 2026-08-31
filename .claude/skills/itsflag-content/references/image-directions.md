# Image directions

A plate is a background, not the subject: textless, near-monochrome, one soft light
source, the subject pushed into the outer third so the centre stays quiet for type.
The renderer then flattens it — grayscale, 55% alpha, an ink multiply, a 22% accent
screen and a scrim. A plate physically cannot introduce a fourth chroma.

Pick a direction id; never write a freehand prompt.

| id | what it is |
| --- | --- |
| `document-macro` | extreme close-up of printed paper, shallow depth of field |
| `fine-print-wall` | a wall of unreadable dense text, flattened |
| `paper-texture` | raking light across a blank sheet's fibre |
| `screen-glow` | an unreadable lit panel in a dark room |
| `terms-scroll` | a long sheet curling away from the camera |
| `architecture-dusk` | plain concrete geometry at last light |
| `signature-line` | a ruled line and an empty box, macro |
| `checkbox-macro` | one small empty checkbox, off-centre |
| `halftone-sky` | overcast sky rendered as coarse print dots |
| `redaction` | printed lines interrupted by solid bars |

## Which templates take a plate

`ig-post`, `ig-portrait`, `ig-story`, `x-card`, `reddit-image`, `li-card`,
`short-cover` — seven of the fourteen. Not `score-card`, `statement`, `big-stat`
or `compare-card`: the score, the quoted clause and the figure are the hero, and a
background behind any of them is decoration the brand forbids. Not `ig-carousel`,
`x-thread-card` or `li-doc` either — those are type-only on purpose. In every one
of the seven cases `plate-not-allowed` is the linter refusing to let a plate be
attached, not a bug.

## Never

- Text, words, letters or numbers in the image.
- A logo, watermark, signage, UI, chart or graph.
- People, faces or hands.
- Gavels, scales, columns, seals — legal-authority theatre.
- Sirens, skulls, hazard tape — fear imagery.
- Sparkles, orbs, meshes, gradients — generic AI iconography.
- Saturated colour of any kind.
