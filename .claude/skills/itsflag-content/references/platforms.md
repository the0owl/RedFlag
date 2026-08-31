# Platforms and templates

`npm run studio -- templates` prints this list live. Sizes are exact: the canvas
*is* the size, so there is no scaling step anywhere.

| id | platform | size | slides | plate | use |
| --- | --- | --- | --- | --- | --- |
| `score-card` | instagram | 1080×1080 | 1 | no | the product's actual output — the highest-value format |
| `statement` | instagram | 1080×1080 | 1 | no | one quoted clause, paper cut |
| `big-stat` | instagram | 1080×1350 | 1 | no | one cited fact set huge, consequence under a rule |
| `compare-card` | instagram | 1080×1080 | 1 | no | two subjects on a hairline split; needs `compare` |
| `ig-post` | instagram | 1080×1080 | 1 | yes | plate on top, type below |
| `ig-portrait` | instagram | 1080×1350 | 1 | yes | feed-dominant crop |
| `ig-carousel` | instagram | 1080×1350 | 2–10 | no | cover then findings, index rail |
| `ig-story` | instagram | 1080×1920 | 1 | yes | safe area 260px top and bottom |
| `x-card` | x | 1600×900 | 1 | yes | type column left, plate column right |
| `x-thread-card` | x | 1600×900 | 2–10 | no | one card per thread post, optional dial |
| `reddit-image` | reddit | 1200×630 | 1 | yes | pair it with a markdown `body` |
| `li-doc` | linkedin | 1200×1500 | 2–10 | no | paper, a rule under every headline |
| `li-card` | linkedin | 1200×627 | 1 | yes | landscape card, plate in the left third |
| `short-cover` | shorts | 1080×1920 | 1 | yes | centred, fitted type |

## Composing a set

- **Alternate cuts.** `--cut` forces one; leaving it off alternates dark and paper
  across the targets, which is brand guidelines §8 applied automatically.
- **One accent per composition.** Do not stack teal, amber and red for variety —
  the linter flags `two-accents`.
- **Carousels:** slide 1 is the claim, the middle slides are the findings, the last
  slide is what to do about it. 5 slides is the default, 10 the ceiling.
- **Reddit** needs both an image and a markdown `body`. A Reddit image with no body
  is half a post.
- **Threads:** one `x-thread-card` per post, numbered by the index rail. Keep a
  thread under six cards.
- **Hashtags:** 8 maximum, lowercase, no spaces, each starting `#`. Enforced as
  `hashtag-count` and `hashtag-format`.
- **Alt text is required** on every item, and it describes the image, not the
  caption.
- **`compare-card` needs a `compare` pair** — two `{label, score}` entries, and
  each score must be a fact value. `ungrounded-compare` is the linter refusing an
  invented score.
- **`big-stat` needs `factIds`** — the card sets the first cited fact's value
  large. With no cited fact it falls back to the slide's score, and with neither
  it draws only the headline.
- **Type size** is per item, not per template: the studio's Type slider (80–140%)
  multiplies the ceiling the auto-fitter may reach for. It cannot overflow a box —
  scaling up raises only the ceiling, never the floor.
