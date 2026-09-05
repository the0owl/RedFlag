# Privacy policy: the extension section

**Status: merged into the site on 2026-09-06. Not yet deployed.**

The store requires the privacy policy you link to cover the extension's own data
handling. `https://itsflag.com/privacy` was thorough about the website and silent
about the extension — it did not contain the word "extension" anywhere — so the
policy needed one new section before that URL could be pasted into the Privacy
tab.

That section now exists in the codebase, in both locales. What remains is
deploying the site: the store reviewer reads the published page, not the repo.
This file is the record of what landed, so the listing and the policy can be
checked against each other later.

## What changed

In `src/lib/legal/docs/privacy.en.ts` and `privacy.ar.ts`, the section below was
inserted immediately **before** `id: "contact"`, and that section was renumbered
from `"15. Contact us"` to `"16. Contact us"` (`"15. اتصل بنا"` → `"16. اتصل بنا"`).

The renumbering is not cosmetic — `legal.test.ts` asserts that every section title
is numbered by its position, that both locales carry the same section ids in the
same order, and that they carry the same block kinds in the same order. The two
blocks below are shaped to satisfy that: `p`, `list`, `p`, `p`.

The effective date in `src/lib/legal/config.ts` was bumped, since this adds a
category of processing to a published policy:

```ts
export const LEGAL_UPDATED_ISO = "2026-09-06";
export const LEGAL_UPDATED: Record<Locale, string> = {
  en: "September 6, 2026",
  ar: "6 سبتمبر 2026",
};
```

Verified with `npx vitest run src/lib/legal` — 92 passing; it checks numbering,
locale parity, table shapes, addresses and the date in one pass. The full suite
(780 tests), `tsc --noEmit` and `eslint src/lib/legal` are also clean.

## English — `privacy.en.ts`

```ts
    {
      id: "browser-extension",
      title: "15. The browser extension",
      blocks: [
        {
          kind: "p",
          text: `Our Chrome extension is a client for this Service rather than a separate product, and it signs in with the same ${LEGAL_SERVICE_NAME} session as the website. It handles less data than the website does, and this section says exactly what.`,
        },
        {
          kind: "list",
          items: [
            "When you run a scan, the extension sends the origin of the site you are on — for example https://example.com — and nothing else about that page. Not the address of the page you are reading, not its path or query string, and none of its content.",
            "The scan itself runs here, exactly as a scan started from the website does: we fetch that site's own published terms from the site and analyze that document. The result is saved to your scan history.",
            "The extension keeps your automatic-scan preference, and the outcome of each scan for 24 hours, in the browser's extension storage. That storage is local to your computer and we cannot read it.",
            "To notice that a page is asking you to create an account, the extension looks for a signup form in the page. That check happens entirely in your browser: it reports to the extension's own background script only that a form was seen, never the page or anything in it.",
            "The extension contains no analytics, no advertising identifiers and no telemetry, and it contacts no server other than ours.",
          ],
        },
        {
          kind: "p",
          text: "It asks Chrome for three permissions, each doing one job: storage, for the preference and the 24-hour cache; notifications, to offer a scan before you sign up and to report a result while the popup is closed; and tabs, to know which site the current tab is on, so that the popup and the toolbar badge describe that site and not another one.",
        },
        {
          kind: "p",
          text: `Removing the extension deletes everything it stored in your browser. Scans already in your history belong to your account and are covered by the rest of this policy, including your right to have them deleted — write to ${LEGAL_CONTACT.privacy}.`,
        },
      ],
    },
```

## Arabic — `privacy.ar.ts`

Matching the English block by block. Worth reading once before the site is
deployed: the English is the authoritative version, and this is the one place in
the deliverable where the wording is a translation rather than the original.

```ts
    {
      id: "browser-extension",
      title: "15. إضافة المتصفح",
      blocks: [
        {
          kind: "p",
          text: `إضافتنا لمتصفح كروم واجهةٌ لهذه الخدمة لا منتجٌ منفصل، وهي تستخدم جلسة ${LEGAL_SERVICE_NAME} نفسها التي يستخدمها الموقع. تتعامل مع بيانات أقل مما يتعامل معه الموقع، وهذا القسم يوضح ما هي بالتحديد.`,
        },
        {
          kind: "list",
          items: [
            "عند تشغيل فحص، ترسل الإضافة أصل الموقع الذي تتصفحه — مثل https://example.com — ولا شيء آخر عن تلك الصفحة: لا عنوان الصفحة التي تقرأها، ولا مسارها ولا معاملات الاستعلام فيها، ولا أي جزء من محتواها.",
            "يجري الفحص نفسه عندنا، تمامًا كأي فحص يبدأ من الموقع: نجلب شروط ذلك الموقع المنشورة من الموقع نفسه ونحلل تلك الوثيقة، ثم تُحفظ النتيجة في سجل فحوصاتك.",
            "تحفظ الإضافة تفضيل الفحص التلقائي، ونتيجة كل فحص لمدة 24 ساعة، في مخزن الإضافات الخاص بالمتصفح. وهذا المخزن محلي على جهازك ولا يمكننا قراءته.",
            "لتعرف أن الصفحة تطلب منك إنشاء حساب، تبحث الإضافة عن نموذج تسجيل في الصفحة. ويجري هذا البحث داخل متصفحك بالكامل؛ فكل ما تُبلغ به خدمتَها الخلفية هو أن نموذجًا قد ظهر، لا الصفحة ولا أي شيء منها.",
            "لا تحتوي الإضافة على أي تحليلات أو معرّفات إعلانية أو قياسات استخدام، ولا تتصل بأي خادم غير خادمنا.",
          ],
        },
        {
          kind: "p",
          text: "وتطلب من كروم ثلاثة أذونات، لكل واحد منها مهمة واحدة: التخزين، للتفضيل ولذاكرة الأربع والعشرين ساعة؛ والإشعارات، لتعرض عليك فحصًا قبل أن تسجّل ولتبلغك بالنتيجة والنافذة مغلقة؛ والتبويبات، لتعرف الموقع المفتوح في التبويب الحالي فتصف النافذة وشارة الأيقونة ذلك الموقع لا موقعًا آخر.",
        },
        {
          kind: "p",
          text: `إزالة الإضافة تحذف كل ما حفظته في متصفحك. أما الفحوصات الموجودة في سجلك فهي تابعة لحسابك ويشملها باقي هذه السياسة، بما في ذلك حقك في حذفها — راسِلنا على ${LEGAL_CONTACT.privacy}.`,
        },
      ],
    },
```

## What this section deliberately does not say

It does not repeat the website's list of sub-processors, retention periods or your
rights, because the extension adds none of its own: a scan run from the extension
becomes an ordinary scan record, held and deleted on the same terms as any other.
Restating those rules in a second place is how two versions of them start to
disagree.


