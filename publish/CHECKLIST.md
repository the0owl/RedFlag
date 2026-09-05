# Submission checklist

In the order the dashboard lists the tabs. Each box is either a paste from
`listing/`, an upload from `assets/`, or a one-line command. Where a box needs a
decision rather than a paste, the file it comes from explains the choice.

## Before you open the dashboard

- [x] Merge the policy section into `src/lib/legal/docs/privacy.en.ts` **and**
      `privacy.ar.ts`, and bump `LEGAL_UPDATED*` in `src/lib/legal/config.ts`.
      Done — section 15, "The browser extension", effective 2026-09-06;
      `npx vitest run src/lib/legal` passes (92 tests), as does the full suite.
- [ ] **Deploy the site.** The store reviewer reads the published page, and
      `https://itsflag.com/privacy` will not mention the extension until this
      ships. **The Privacy tab cannot be completed truthfully before it does.**
- [ ] Create the reviewer's test account on itsflag.com, with credits left on it.
      Not your own account.
- [ ] Make sure `support@itsflag.com` receives mail.
- [ ] `npm run test:ext` — 107 tests, all passing.
- [ ] `node publish/scripts/build-zip.mjs` — rebuild if anything under
      `extension/` changed since `build/itsflag-ai-1.0.0.zip` was written.
- [ ] Load `extension/` unpacked in Chrome and run one scan end to end, plus one
      scan of a host with no terms.
- [ ] Confirm the two example URLs in the test instructions still behave as
      described — `https://github.com` scans, `https://api.github.com` reports no
      terms. If either has changed, swap in whatever you just watched work.

## Package

- [ ] Upload `publish/build/itsflag-ai-1.0.0.zip`.
- [ ] Check the parsed manifest the dashboard shows back: version `1.0.0`,
      permissions `storage` / `notifications` / `tabs`, host permission
      `https://itsflag.com/*` only. No localhost — the builder strips it.

## Store listing

Everything on this tab is in `listing/store-listing.md`.

- [ ] **Description** — paste the block. Plain text; the store renders no markdown.
- [ ] **Category** — Productivity (subcategory Tools, if offered).
- [ ] **Language** — English (United States).
- [ ] **Store icon** — `assets/icon-128.png`.
- [ ] **Screenshots** — upload all five *in filename order*; the store shows them
      in upload order and the sequence is deliberate.
- [ ] **Small promo tile** — `assets/promo-small-440x280.png`.
- [ ] **Marquee promo tile** — `assets/promo-marquee-1400x560.png`.
- [ ] **Global promo video** — leave empty.
- [ ] **Official URL** — `https://itsflag.com`, only if the domain is already
      verified on the Account page. Skip it otherwise; it is optional.
- [ ] **Homepage URL** — `https://itsflag.com`.
- [ ] **Support URL** — `https://itsflag.com`, or a `/support` page if you would
      rather add one first. See the note in `store-listing.md`.
- [ ] **Mature content** — No.
- [ ] **Google Analytics** — leave empty.

Title and short description are not editable here: both live in
`extension/manifest.json` and change only by shipping a new package.

## Privacy

Every answer, with the code it was read out of, is in `listing/privacy-tab.md`.

- [ ] **Single purpose** — paste.
- [ ] **`storage`** justification — paste.
- [ ] **`notifications`** justification — paste.
- [ ] **`tabs`** justification — paste.
- [ ] **Host permissions** — paste the `https://itsflag.com/*` block. If the form
      gives one box covering the content-script matches too, append the
      `http://*/*` + `https://*/*` block; broad matches are the thing a reviewer
      asks about, so answer it first.
- [ ] **Are you using remote code?** — *No, I am not using remote code.*
- [ ] **Data usage** — tick **Web history** and nothing else. Eight other
      categories, eight reasons they are No, in the table.
- [ ] **Certifications** — all three. The form will not submit without them.
- [ ] **Privacy policy URL** — `https://itsflag.com/privacy`. Only after the
      extension section is deployed.

## Distribution

From `listing/distribution.md`.

- [ ] **Visibility** — Public, or Unlisted for a first pass (installs from a
      link, still reviewed, invisible in search until you flip it).
- [ ] **Distribution** — All regions.
- [ ] Leave the "part of a family of items" box alone; there is no second item.
- [ ] Nothing to set under payments. Pro is billed on the website.

## Test instructions

- [ ] Paste the block from `listing/distribution.md`, with the test account's real
      address and password filled into the two placeholders.

## Submit

- [ ] "Why can't I submit?" should be gone. If it is not, it names the tab; every
      required field on every tab is covered above.
- [ ] Submit for review.

## After it is published

- [ ] Install from the store listing on a machine that has never had the unpacked
      copy loaded — that is the only way to see what a new user sees.
- [ ] Re-run `node publish/scripts/render-assets.mjs` whenever the popup changes,
      and re-upload the screenshots. Stale artwork is the usual reason a listing
      stops matching the product.
- [ ] Bump `version` in `extension/manifest.json` before every subsequent upload;
      the store rejects a package whose version it has already seen.
