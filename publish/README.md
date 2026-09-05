# Publishing ItsFlag AI to the Chrome Web Store

Everything the store asks for, written to be pasted rather than rewritten. The
item already exists as a draft (`llgecnkeopehapnogmbggecfncdgbobp`), so this is
filling in a draft, not creating a listing.

If you only want to submit, work through [CHECKLIST.md](CHECKLIST.md) — it is the
same material as a tick-list, in dashboard order. Read this file for what is in
the folder, and for the two things that have to happen outside it.

## What is here

| Path | What it is |
| --- | --- |
| `build/itsflag-ai-1.0.0.zip` | The package to upload on the **Package** tab. 17 files, 31 KB. |
| `listing/store-listing.md` | Every field on the **Store listing** tab, in order, with the copy to paste. |
| `listing/privacy-tab.md` | Every answer on the **Privacy** tab: single purpose, one justification per permission, the remote-code answer, the nine data-usage boxes, the three certifications. |
| `listing/privacy-policy-addendum.md` | A change to the **website**, not the extension. The store will not accept a policy that never mentions the extension. |
| `listing/distribution.md` | The **Distribution** tab, and the **Test instructions** the reviewer reads. |
| `assets/*.png` | The eight images to upload: store icon, five screenshots, two promo tiles. |
| `assets/src/` | The HTML each image is rendered from. Not uploaded. |
| `scripts/build-zip.mjs` | Rebuilds the package from `extension/`. |
| `scripts/render-assets.mjs` | Rebuilds all eight images from `assets/src/`. |

## Two things have to happen outside this folder

Neither is optional, and neither can be done from here.

**1. The published privacy policy has to mention the extension.** Done in the
codebase, not yet on the site. `https://itsflag.com/privacy` was thorough about
the website and did not contain the word "extension" anywhere; the store requires
the policy you link to cover the extension's own data handling. The section is
now in `src/lib/legal/docs/privacy.en.ts` and `privacy.ar.ts` as section 15, "The
browser extension", with the effective date bumped to 2026-09-06 —
[listing/privacy-policy-addendum.md](listing/privacy-policy-addendum.md) records
exactly what landed. **What remains is deploying the site.** A reviewer reads the
published page, so until the deploy is live the Privacy tab's URL still points at
a policy that says nothing about the extension.

**2. The reviewer needs an account.** The popup's first screen asks you to sign
in, and there is no way past it. A reviewer who installs the extension and finds
a wall rejects the item. Create a throwaway account on itsflag.com with credits
left on it, and put the address and password in the Test instructions box. Do not
reuse your own account.

One more, less urgent but promised in public: `support@itsflag.com`,
`privacy@itsflag.com` and `legal@itsflag.com` are named on the live legal pages
and must receive mail before the listing goes public.

## Rebuilding

Both scripts are dependency-free and safe to re-run; both overwrite their output.

```bash
node publish/scripts/build-zip.mjs
```

Packages `extension/` for upload. It drops the `*.test.js` files and strips
`http://localhost:3000/*` from the manifest's host permissions, so the source
tree stays loadable with **Load unpacked** as the dev build while the uploaded
copy carries only `https://itsflag.com/*`. Timestamps are fixed, so the same
source produces the same bytes. Run it again after any change under `extension/`;
the version in the filename comes from the manifest.

```bash
node publish/scripts/render-assets.mjs
```

Re-renders the eight images with headless Chrome. The popup in every screenshot is
the real shipped popup — `assets/src/popup-mock.html` loads `popup.html`,
`popup.js` and `popup.css` in an iframe with `chrome` faked and the clock frozen —
so the artwork cannot drift from the product: change the popup, run this, and the
listing follows. It prints the measured size and PNG colour type of each file;
`rgb` is the proof the store's "24-bit PNG, no alpha" requirement is met. Pass a
substring to render a subset, e.g. `node publish/scripts/render-assets.mjs marquee`.

Needs Chrome on the machine. It looks in the usual install locations; if yours is
elsewhere, set `CHROME=/path/to/chrome`.

## What "Why can't I submit?" is about

The dashboard shows that link until every required field on every tab is filled.
For this draft it means, in the order the tabs are listed: a package on
**Package**; a description, category, language, store icon and at least one
screenshot on **Store listing**; single purpose, a justification for each of the
four permissions, the remote-code answer and the three certifications on
**Privacy**, plus a privacy policy URL; and a visibility and a region on
**Distribution**. The checklist walks all of it.

Nothing in the extension itself is blocking submission — `npm run test:ext`
passes and the package is built. What is missing is the paperwork, and the two
items above.

## What stays manual

- Loading `extension/` unpacked in real Chrome and running one scan end to end.
  Everything here is verified by tests and by rendered pixels, not by a human
  clicking, and one real run before upload is worth the two minutes.
- Creating the three mailboxes, and the reviewer's test account.
- Deploying the site, so the published policy carries the extension section.
- The upload itself. Review usually takes a few days; a first submission can take
  longer, and an item with broad content-script matches sometimes gets a question
  about them — [listing/privacy-tab.md](listing/privacy-tab.md) answers that one
  before it is asked.
