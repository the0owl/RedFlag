# ItsFlag AI Chrome Extension

A Manifest V3 extension that scans the terms of service of sites you visit or
sign up to, reusing the ItsFlag AI (itsflag.com) scan engine.

## Requirements

You must be **signed in at https://itsflag.com** in the same browser profile.
The extension reuses your site session to call the scan API — it does not have
its own login.

## Load unpacked (development)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this `extension/` folder.
4. The ItsFlag icon appears in the toolbar; click it for the popup.

## What auto scan does

Off by default. Turned on, the plan decides: Pro scans each new site as you open
it, Free offers a notification first, so a credit is only ever spent on a scan
you asked for. A site scanned in the last 24 hours is served from the local cache
instead of being scanned again.

Only the **origin** of a tab is ever sent for analysis — never the path or query.

## Scans in progress

A running scan is recorded in `chrome.storage.local` under `scanning:<domain>`, one
key per site, so several sites can be scanned at once and the popup shows the one
belonging to the tab you are on. The popup follows those keys through
`chrome.storage.onChanged`, so it picks up a scan started by auto scan, survives
being closed and reopened mid-scan, and turns into the report by itself.

The step it shows is derived from how long the scan has been running rather than
stored, which is why reopening the popup resumes mid-sequence. `/api/analyze`
reports no stages — only the switch to the backup model — so the steps are paced
on the clock, with the same copy as the website's loading screen.

## When a scan finds nothing to score

`/api/analyze` names its failures, and `lib/errors.js` is the single catalogue the
popup and the worker both read. Each entry has the title, the explanation, the one
action that helps, and a badge marker: **—** for a site with nothing to score
(`noDocsFound`, `notLegalDoc`), **!** for a scan that went wrong. A site with no
Terms page says so — in the popup as a named card with the domain and a link to
paste the URL on itsflag.com, on the badge as `—`, and in a `fail:<origin>`
notification, since the popup is closed for most scans. Silently reverting to
"no scan yet" is the one outcome that reads as a broken extension.

The two failures that describe the *site* rather than the attempt are remembered
under `nodoc:<domain>` for the same 24 hours as a score, so auto scan stops
re-scanning and re-announcing a site that has nothing to score, and the popup can
still say why after you have scanned something else. Clicking **Scan this site**
ignores that record — an explicit ask always gets a fresh scan — and a scan that
does produce a score deletes it. A busy model or an expired session is not a fact
about the site, so those are never remembered.

A failed scan spends no credit.

## Dev vs production origin

`config.js` exports `BASE_URL`, defaulting to `https://itsflag.com`. To test
against a local server, change it to `http://localhost:3000` (already listed in
the manifest's `host_permissions`) and reload the extension.

## Tests

jsdom tests cover the libs, the popup (`extension/tests/popup.test.js`, driving
the real `popup.html` + `popup.js`) and the service worker's message and tab
handling (`extension/tests/background.test.js`, over a mocked `chrome`) —
including two sites being scanned at the same time:

```bash
npm run test:ext
```
