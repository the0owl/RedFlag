# RedFlag Chrome Extension

A Manifest V3 extension that scans the terms of service of sites you visit or
sign up to, reusing the RedFlag (itsflag.com) scan engine.

## Requirements

You must be **signed in at https://itsflag.com** in the same browser profile.
The extension reuses your site session to call the scan API — it does not have
its own login.

## Load unpacked (development)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this `extension/` folder.
4. The RedFlag icon appears in the toolbar; click it for the popup.

## Dev vs production origin

`config.js` exports `BASE_URL`, defaulting to `https://itsflag.com`. To test
against a local server, change it to `http://localhost:3000` (already listed in
the manifest's `host_permissions`) and reload the extension.

## Tests

Unit tests for the extension libs run with jsdom:

```bash
npm run test:ext
```
