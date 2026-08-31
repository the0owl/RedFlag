---
name: itsflag-content
description: Use when producing ItsFlag AI social content — posts, carousels, X threads, Reddit posts, LinkedIn documents or story covers — or when planning a content calendar, writing captions from scan data, or generating brand imagery. Enforces grounded-only numbers and the Evidence design system.
---

# ItsFlag AI content

Every post is evidence. One number, one clause, one finding — from the database,
never invented.

## The one rule

**Every number in every caption, headline and body must come from the fact pack.**
Not "thousands of documents", not "most sites", not a rounded figure. If a number
is not in the fact pack, the sentence does not ship. A validator enforces this and
refuses the save, so writing around it only costs a round trip.

Read `references/facts.md` before drafting.

## Workflow

1. **See what exists.** `npm run studio -- list` for packs,
   `npm run studio -- templates` for the fourteen formats.
2. **Choose formats.** Read `references/platforms.md`. Alternate the dark cut and
   the paper cut across a set — nine dark posts read as one dark rectangle.
3. **Draft.**

   ```bash
   npm run studio -- draft "<brief>" --targets score-card,ig-post,x-card
   ```

   For one scan:

   ```bash
   npm run studio -- from-scan <scanId> --targets score-card,reddit-image
   ```

   For a week:

   ```bash
   npm run studio -- calendar "<theme>" --days 5
   ```

4. **Fix violations.** A refused save prints `[code] message` per problem. An
   `ungrounded-number` means the draft invented a figure — redraft it. Do not
   hand-edit the number into something that happens to pass.
5. **Render.** Open the printed `/studio/export?pack=<slug>&auto=1` URL. Pixels
   need a browser canvas; there is no headless rasteriser in this repo.
6. **Review before posting.** The score, the dial sweep and the band chip must
   agree. The alt text must describe the image. One red word per card.

## The studio UI

`/studio` (superadmin only) is the same machine with a preview: brief on the left,
canvas in the middle, copy editor on the right. Use it when the copy needs
hand-work or a plate; use the CLI when you want a whole set in one command. Both
write to the same pack library, deployed or local.

## Images

A plate is an optional, textless, duotone background — never the subject. Only
seven of the fourteen templates have a plate region (`ig-post`, `ig-portrait`,
`ig-story`, `x-card`, `reddit-image`, `li-card`, `short-cover`); the other seven
are type-only by design — the score card, the statement card, the big stat and
the comparison especially, because the number is the hero and decoration around
it is a brand misuse. Read
`references/image-directions.md` and pick one of the ten directions.
Never write a freehand image prompt: the direction library is what stops a
generated image from introducing a fourth chroma.

The image provider (base URL, model, key) is configured in Admin → Image provider
and encrypted at rest. If it is unset, `plate_no_provider` is the correct outcome,
not a reason to skip the plate silently.

## Voice

Read `references/voice.md`. In short: short sentences, concrete nouns, the finding
then the consequence. Never say a clause is illegal. Never characterise a company
beyond quoting its own document. Never promise legal advice.

## Do not

- Invent a number, a percentage, a partner count or a date.
- Recolour the pennant, put the staff in red, or use red for anything but the mark
  and a high finding.
- Machine-translate Arabic copy — draft it in Arabic with `--locale ar`.
- Translate the wordmark. "ItsFlag" stays Latin in both locales.
- Add a dependency in order to render a PNG.
