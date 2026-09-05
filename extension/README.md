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
