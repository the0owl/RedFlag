# Privacy tab

The answers below are read out of the code, not estimated. Where a judgement was
made, the reasoning is written down so you can overrule it.

Two facts decide almost every answer on this tab:

- The extension makes exactly two network requests, both to `https://itsflag.com`:
  `GET /api/me` for the plan, and `POST /api/analyze` with a body of
  `{"url": "<origin>", "language": "en"}`. Grep for `fetch(` in `extension/` —
  there is nothing else.
- `siteOrigin()` in `background.js` reduces the tab's URL to its origin before it
  is ever used. The path, the query and the page's contents never leave the
  browser.

---

## Single purpose

```
ItsFlag AI has one purpose: to tell you what a website's Terms of Service says
before you agree to it. From the toolbar, it takes the address of the site you are
on, has itsflag.com locate and read that site's own terms, and shows a risk score
with the clauses behind it. Every permission it asks for serves that one job.
```

---

## Permission justifications

### `storage`

```
Stores the auto-scan preference and a 24-hour, per-domain cache of results: a
score, or the fact that a site publishes no terms at all. The popup is destroyed
every time it closes, so chrome.storage.local is the only way a scan started in
one popup session can still be shown in the next, and the only way revisiting a
site can be instant instead of spending another credit. Nothing in storage is sent
anywhere; it is read by the popup and the extension's own service worker.
```

### `notifications`

```
Two notifications, both about something the user asked for or is about to do:

1. When a page shows a signup form and auto scan is on, an offer to check that
   site's terms first, with Scan and Dismiss buttons. Auto scan is off by default
   (DEFAULT_MODE = "manual"), so this cannot appear until the user turns it on.
2. When a scan finishes, or fails, while the popup is closed — which is most
   scans, since a popup closes the moment you click away. It reports the score, or
   names the reason there is none.

There is no marketing, no re-engagement and no third notification.
```

### `tabs`

```
The extension needs to know which site the current tab is on, and when that
changes, so that (a) the popup shows the result for the site you are looking at,
and (b) the toolbar badge shows that site's score rather than the last site
scanned. It uses chrome.tabs.query for the active tab, chrome.tabs.get for the tab
a finished scan belongs to, and onActivated/onUpdated to repaint the badge when
you switch or navigate. Only the origin is read from the tab URL, by siteOrigin();
the path and query are discarded before anything else touches it. Tab titles,
history and the list of open tabs are never read.
```

### Host permission — `https://itsflag.com/*`

```
This is our own API and the only host the extension talks to. GET /api/me returns
the plan for the signed-in user; POST /api/analyze sends {"url": "<origin>",
"language": "en"} and streams back the score and the flags. Both use the
itsflag.com session cookie, which is why the host permission is needed — the
extension deliberately has no second sign-in of its own, and does not request the
"cookies" permission, so it never reads a cookie itself.
```

### Content script on `http://*/*` and `https://*/*`

If the dashboard gives one box for host permissions, add this to the paragraph
above; broad matches are the thing a reviewer will ask about, so answer it before
they do.

```
The whole point of the extension is to warn you before you agree to terms, and the
page where that matters is whichever page happens to ask you to create an account.
That cannot be known in advance, so a small content script runs on ordinary pages
and looks for a signup form in the DOM: an identifier field, a password field, and
a create-account-style submit button (lib/signup.js, 40 lines).

What it does with what it finds is the important part. It sends the service worker
one message, {type: "signup-detected"}, with no payload — not the URL, not the form
fields, not a single character of the page. It fires at most once per page load and
then disconnects its observer, and it stops watching after 20 seconds regardless.
No page content, and no fact about the page beyond "this looks like a signup",
leaves the tab.

The script injects nothing into the page and does not modify it.
```

---

## Are you using remote code?

**No, I am not using remote code.**

```
Everything the extension runs is in the package. There is no eval, no injected
<script>, no CDN and no hosted module. The two network calls fetch JSON and NDJSON
data from itsflag.com and nothing else; lib/signup.js is loaded with
chrome.runtime.getURL, from the package itself.
```

---

## Data usage

Tick one box. Everything else stays unticked, and the reasoning is below so the
answer can be defended — or changed — rather than guessed at again later.

| Category | Answer | Why |
| --- | --- | --- |
| **Web history** | **Yes** | A scan sends the origin of the site you are on to itsflag.com, and the scan is kept in your history there with a timestamp. That is a record of a site you visited, which is what this category means. |
| Personally identifiable information | No | The extension holds none. `/api/me` also answers the website, so it returns the account email — `fetchMe()` takes `isPro`, `unlimited` and `creditsLeft` and drops the rest, so the email never enters the extension. `api.test.js` pins that, because this answer depends on it. |
| Authentication information | No | The extension never reads a credential. It has no `cookies` permission; requests use `credentials: "include"` and Chrome attaches the itsflag.com cookie itself. |
| Financial and payment information | No | Payment happens on the website, through its provider's own checkout. The extension reads one boolean, `isPro`. |
| Health information | No | — |
| Personal communications | No | — |
| Location | No | No geolocation API, no IP lookup. |
| User activity | No | Nothing about how you interact with a page is recorded or sent. The content script looks at the DOM for a signup form and reports a bare `{type: "signup-detected"}`; no clicks, keys, scrolling or mouse position. |
| Website content | No | The extension transmits no page content. It sends the site's origin, and itsflag.com then fetches that site's own public terms document server-side. |

The last one is the answer most likely to be questioned, so it is worth being able
to say plainly: the page you are reading is never uploaded. What gets read is the
site's published terms, fetched from the site by our server, from the origin the
extension sent.

---

## Certifications

All three are true, and all three must be ticked or the form will not submit.

| Certification | True because |
| --- | --- |
| I do not sell or transfer user data to third parties, outside of the approved use cases | The privacy policy states it in as many words: "we do not sell or rent personal data". The processors it lists (hosting, payments, the AI reader) are service providers under the approved use cases, not buyers. |
| I do not use or transfer user data for purposes unrelated to my item's single purpose | The only data path is origin in, score out. The policy states scans are not used for advertising and not used to train models. |
| I do not use or transfer user data to determine creditworthiness or for lending purposes | Not applicable to anything the product does. |

---

## Privacy policy URL

```
https://itsflag.com/privacy
```

**This field is the one blocker on this tab, and it is now half-cleared.** The
policy did not mention the extension anywhere, and the store requires the posted
policy to cover the extension's own data handling. Section 15, "The browser
extension", has been added to `src/lib/legal/docs/privacy.en.ts` and its Arabic
twin — `legal.test.ts` enforces that the two locales stay in step, and it passes.

What is left is deploying the site. Paste this URL once
`https://itsflag.com/privacy` actually renders that section; a reviewer reads the
published page, not the repository.




