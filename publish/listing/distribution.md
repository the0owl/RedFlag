# Distribution and test instructions

Two short tabs, and one of them holds a real blocker: the reviewer cannot see
anything without an account.

---

## Distribution

| Field | Value | Why |
| --- | --- | --- |
| Visibility | **Public** | Or **Unlisted** for a first pass: the item installs from a link, the listing renders exactly as it will in public, and nothing shows up in search until you flip it. Review still happens, so nothing is skipped — Public later needs no second review unless the package changes. |
| Distribution | **All regions** | Nothing in the extension is region-specific. The listing is English-only, which the Language field already says; that is not a reason to withhold it anywhere. |
| Payments | Nothing to set | Pro is billed on itsflag.com through its own payment provider. The extension takes no payment, so Chrome Web Store payments are not involved. |

Do not tick anything about being part of a family of related items unless there is
a second item; there is not.

---

## Test instructions

This tab is not optional here. The popup's first screen asks you to sign in, and a
reviewer who installs the extension and gets a sign-in wall — with no way past it —
is a reviewer who rejects the item. Give them an account.

**Before submitting: create a test account on itsflag.com** with free credits left
on it (or `unlimited` set, if you would rather they not run out mid-review), and
put its address and password in the box below. Do not reuse a personal account.

```
The extension is a client for itsflag.com and uses the session from that site, so
it needs a signed-in account to do anything. Please use:

    Email:    <test account address>
    Password: <test account password>

1. Sign in at https://itsflag.com/login with the account above. The extension
   picks that session up; there is no separate sign-in inside the extension.
2. Open a site that publishes terms — for example https://github.com — and click
   the ItsFlag AI icon, then "Scan this site". It is not instant: the popup reports
   which step it is on and how long it has been running, and you can close it and
   open it again without losing the scan.
3. The result is a score out of 100 with the flags tallied by severity. "Show the
   full scan" opens the full report, clause by clause, on itsflag.com.
4. To see the no-terms path, scan a host that publishes none — an API endpoint such
   as https://api.github.com. The popup names the reason rather than silently
   reverting, and no credit is spent.
5. To see the signup warning, switch "Auto scan" on in the popup, then open a page
   with a signup form. Chrome shows a notification offering to scan that site's
   terms first, with Scan and Dismiss. It is off until you switch it on.

Only the origin of the site (for example https://example.com) is sent for a scan —
never the page you are on, its path, its query or its content.
```

Steps 4 and 5 are worth leaving in. They are the two behaviours a reviewer is most
likely to mistake for a bug, or for something the listing did not disclose.
