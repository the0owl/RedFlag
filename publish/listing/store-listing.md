# Store listing

Every heading below is a field on the **Store listing** tab, in the order the
dashboard shows them. Paste the block underneath it. Nothing here needs editing
before it goes in.

---

## Title

```
ItsFlag AI — Terms of Service Scanner
```

Already set, 37 of 75 characters. The em dash is deliberate: the store truncates
long titles in search results, and everything before the dash still reads.

---

## Short description

Not editable in the dashboard — it is `description` in `extension/manifest.json`,
and it is what appears under the title in search results:

```
Scan the terms of service of sites you visit or sign up to.
```

59 of the 132 characters allowed. Changing it means shipping a new package.

---

## Description

The field takes 16,000 characters; this is about 2,300. Plain text only — the
store renders no markdown, so the bullets below are literal `•` characters and
the headings are just short lines.

```
Nobody reads the terms. ItsFlag AI does.

One click finds the Terms of Service of the site you are on, reads it, and scores
it out of 100 — the higher the number, the more the terms take from you — with
every red flag quoted from the source text, so you can check the wording yourself
instead of taking our word for it.

What a scan gives you

• A toxicity score out of 100 and a plain verdict: low, medium or high risk.
• The flags tallied by severity, so serious problems are easy to tell from
  cosmetic ones.
• Every flag quoted from the document, next to the clause it came from.
• The full report, and your scan history, on itsflag.com.

A warning before you agree, not after

When a page asks you to create an account, the extension offers to check that
site's terms first — one click scans, one click dismisses. Automatic scanning is
off until you switch it on, and the popup says what it will do once it is on: on
the free plan you are asked before each scan, because each one spends a credit; on
Pro, a new site is scanned as you open it and the toolbar icon carries the result.

When there is nothing to read, it says so

Plenty of sites publish no terms at all. That gets a straight answer — the
reason, the site, and the option to paste the link if you know where it is —
rather than a scan that quietly gives up. A scan that finds nothing costs no
credit, and the site is remembered for a day, so you are not asked the same
question tomorrow.

Made to stay out of the way

• One scan per site, in whichever tab you are on. A second tab on the same site
  joins the scan instead of paying for it twice.
• Live progress: the step it is on, and how long it has been running. Close the
  popup mid-scan and open it again — the scan is still there.
• Results are kept for 24 hours, so going back to a site is instant.
• The toolbar icon carries the score, so you can check any tab later.

What leaves your browser

Only the address of the site — its origin, such as https://example.com. Never the
page you are reading, never the path, never the query, never the contents of the
page. Signup forms are recognised inside the page itself, and nothing about the
page is sent anywhere. Scans run on itsflag.com under your account.

Privacy policy: https://itsflag.com/privacy

Account and pricing

Free to start. Pro removes the scan limit. The extension uses the itsflag.com
session you are already signed in to — no second account to create, and no card
needed to install it.

ItsFlag AI reads documents and points at what is in them. It is not a lawyer and
does not give legal advice.
```

---

## Category

**Productivity**. If a subcategory is offered, **Tools** — the extension is used
on any site rather than inside one workflow. "Make Chrome yours" is for themes and
appearance, and a wrong category is a common reason a listing is rejected.

## Language

**English (United States)**. The extension ships English strings only. Arabic
exists on the website but not in the extension, so listing it here would promise
something the package does not do.

---

## Graphic assets

All of it is generated — `node publish/scripts/render-assets.mjs` rebuilds every
file below from `publish/assets/src/`. The store requires 24-bit PNG with no alpha
channel, which is what the renderer produces; the script prints the colour type it
measured, so `rgb` in its output is the proof.

| Field | Upload | Size |
| --- | --- | --- |
| Store icon | `publish/assets/icon-128.png` | 128x128 |
| Screenshot 1 | `publish/assets/screenshot-1-report.png` | 1280x800 |
| Screenshot 2 | `publish/assets/screenshot-2-signup.png` | 1280x800 |
| Screenshot 3 | `publish/assets/screenshot-3-no-terms.png` | 1280x800 |
| Screenshot 4 | `publish/assets/screenshot-4-progress.png` | 1280x800 |
| Screenshot 5 | `publish/assets/screenshot-5-account.png` | 1280x800 |
| Small promo tile | `publish/assets/promo-small-440x280.png` | 440x280 |
| Marquee promo tile | `publish/assets/promo-marquee-1400x560.png` | 1400x560 |

Upload the screenshots in that order — the store shows them in upload order, and
the sequence is deliberate: the result first, then the moment the extension is
useful, then the honest failure, then what a scan looks like while it runs, then
what a new install actually shows.

The popup in every screenshot is the real popup: `popup-mock.html` loads the
shipped `popup.html`, `popup.js` and `popup.css` in an iframe with `chrome` faked
and the clock frozen. The listing cannot drift from the product, and re-rendering
months from now produces the same pixels.

**Global promo video** — leave empty. It is optional, and an empty field is better
than a video that ages faster than the product.

---

## Additional fields

| Field | Value | Why |
| --- | --- | --- |
| Official URL | `https://itsflag.com` | Only selectable once the domain is verified in the dashboard's Account page. Skip it if verification is not done — it is optional, and it is the one field here that needs something outside the store. |
| Homepage URL | `https://itsflag.com` | |
| Support URL | `https://itsflag.com` | See the note below. |

**Support URL.** The site has no support page today, and the field takes a URL, not
an address. Two honest options:

1. Point it at `https://itsflag.com` and submit now. Nothing is broken: the
   published privacy policy already names `support@itsflag.com`.
2. Add a small `/support` page to the site that names `support@itsflag.com`,
   `privacy@itsflag.com`, and what to expect, then point the field at it. Better
   for users, and it is what reviewers look for — but it is a website change, not
   part of this folder.

Either way, `support@itsflag.com` must receive mail before the listing goes
public. The legal pages already publish it as the support channel, so an
unreachable mailbox is a broken promise on a page users can read today.

## Mature content

**No.** The extension does not host, generate or surface mature content; it reads
legal documents.

## Google Analytics

Leave empty. The extension sends nothing to an analytics service, and the privacy
policy says as much ("We use no advertising or analytics trackers").


