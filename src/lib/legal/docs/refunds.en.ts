import {
  LEGAL_CONTACT,
  LEGAL_MIN_AGE,
  LEGAL_PRICING,
  LEGAL_SERVICE_NAME,
  LEGAL_UPDATED,
  LEGAL_UPDATED_ISO,
} from "../config";
import type { LegalDoc } from "../types";

const { proPrice, freeCredits, refundWindowDays } = LEGAL_PRICING;

/**
 * Billing & Refunds — English (authoritative). Prices and credit counts come
 * from `lib/env.ts`, so this page cannot state a figure the product does not
 * charge.
 */
export const refundsEn: LegalDoc = {
  id: "refunds",
  title: "Billing & Refunds",
  summary: `What Pro costs, when you are charged, how to cancel, and when you get your money back.`,
  updated: LEGAL_UPDATED.en,
  updatedIso: LEGAL_UPDATED_ISO,
  sections: [
    {
      id: "plans",
      title: "1. Plans and prices",
      blocks: [
        {
          kind: "table",
          head: ["Plan", "Price", "What you get"],
          rows: [
            ["Free", "No charge", `${freeCredits} scan credits, your full scan history, and results in English or Arabic`],
            ["Pro", `${proPrice} per month`, "Unlimited scans subject to fair use, full history, and priority analysis"],
          ],
        },
        {
          kind: "p",
          text: `Prices are in US dollars and exclude any tax that may apply where you live. Pro is a rolling monthly subscription — there is no minimum term, no setup fee, and no cancellation fee.`,
        },
        {
          kind: "p",
          text: `You must be at least ${LEGAL_MIN_AGE} to hold an account, and if you are under 18 a parent or legal guardian must consent to the purchase and is responsible for the charges.`,
        },
      ],
    },
    {
      id: "credits",
      title: "2. How scan credits work",
      blocks: [
        {
          kind: "p",
          text: `A new free account starts with ${freeCredits} scan credits. Each successful scan uses one credit.`,
        },
        {
          kind: "callout",
          tone: "good",
          title: "A failed scan is free",
          text: "A credit is deducted only when a scan completes and produces a result. If we cannot find a legal document, cannot retrieve the page, or the analysis fails, you keep the credit.",
        },
        {
          kind: "p",
          text: "Free credits do not expire and are not refundable, transferable, or exchangeable for money. They are not a stored-value product. Upgrading to Pro removes the credit limit entirely; if you later return to Free, any credits you had not used are still there.",
        },
        {
          kind: "p",
          text: '"Unlimited" on Pro means unlimited ordinary use. Automated, scripted, or bulk scanning is not permitted — see the acceptable-use section of our Terms of Service.',
        },
      ],
    },
    {
      id: "billing-cycle",
      title: "3. Billing and renewal",
      blocks: [
        {
          kind: "p",
          text: `Payment is taken by our payment provider, Stripe. You enter your card details on their checkout page; we never receive or store them.`,
        },
        {
          kind: "list",
          items: [
            `The first charge of ${proPrice} is taken when you subscribe, and Pro is active immediately.`,
            "The subscription renews automatically each month on the same date, at the same price, until you cancel.",
            "Each renewal is charged to the payment method on file. Update it at any time through the billing portal, reachable from your profile page.",
            "Stripe emails you a receipt for every charge. Past invoices are available in the billing portal.",
          ],
        },
        {
          kind: "p",
          text: "By subscribing you authorize these recurring charges. If you want to be reminded before a renewal, Stripe's receipts and your card statement are the record; we do not send a separate pre-renewal notice for an unchanged price.",
        },
      ],
    },
    {
      id: "cancellation",
      title: "4. Cancelling",
      blocks: [
        {
          kind: "p",
          text: "You can cancel Pro at any time, without giving a reason, from your profile page — open the billing portal and cancel there. Cancellation takes effect at the end of the period you have already paid for.",
        },
        {
          kind: "list",
          items: [
            "Pro features stay active until the end of the current billing period.",
            "No further charges are taken after you cancel.",
            "Your account, your scan history, and your shared links are untouched — cancelling downgrades you to Free, it does not delete anything.",
            "On the Free plan you keep any unused scan credits from before you upgraded.",
          ],
        },
        {
          kind: "p",
          text: `Cancelling a subscription and closing an account are different actions. To delete your account and data, see the retention section of our Privacy Policy or email ${LEGAL_CONTACT.privacy}. Closing your account does not automatically stop a subscription, so cancel first.`,
        },
        {
          kind: "p",
          text: `If you cannot reach the billing portal for any reason, email ${LEGAL_CONTACT.support} from the address on your account and we will cancel it for you. A cancellation request sent before your renewal date is honoured as of that date, even if we reply after it.`,
        },
      ],
    },
    {
      id: "refunds",
      title: "5. Refunds",
      blocks: [
        {
          kind: "callout",
          tone: "good",
          title: `Your first charge is refundable for ${refundWindowDays} days`,
          text: `If Pro is not what you expected, email ${LEGAL_CONTACT.support} within ${refundWindowDays} days of your first Pro charge and we will refund it in full. You do not need to justify the request.`,
        },
        {
          kind: "subheading",
          text: "What is refundable",
        },
        {
          kind: "table",
          head: ["Situation", "Outcome"],
          rows: [
            [`Request within ${refundWindowDays} days of your first Pro charge`, "Full refund"],
            ["Duplicate charge, or a charge after you cancelled", "Full refund, always"],
            ["Charged for a period in which the Service was substantially unavailable through our fault", "Full or partial refund for that period"],
            ["A renewal you did not intend, reported before you used any Pro scan in that period", "Full refund at our discretion — we do not withhold money for an unused month"],
            ["A renewal in a month you used the Service", "Not refundable; cancel to stop future charges"],
            ["Part of a month after you cancel mid-period", "Not refunded, but Pro stays active until the period ends"],
          ],
        },
        {
          kind: "p",
          text: "Beyond those cases, payments for a period already begun are not refundable. We will always refund a charge that was our error.",
        },
        {
          kind: "subheading",
          text: "How to request one",
        },
        {
          kind: "p",
          text: `Email ${LEGAL_CONTACT.support} from the address on your account with the date and amount of the charge. We answer within five business days. An approved refund is issued to the original payment method and typically reaches your statement within 5 to 10 business days, depending on your bank — that final leg is outside our control.`,
        },
        {
          kind: "callout",
          tone: "info",
          title: "Statutory rights come first",
          text: "If you are a consumer in the European Union, the United Kingdom, or another jurisdiction with a statutory cooling-off or withdrawal right, that right applies in addition to this policy and is not reduced by it. Where such a right gives you more than this section does, you get the more generous outcome.",
        },
      ],
    },
    {
      id: "price-changes",
      title: "6. Price changes",
      blocks: [
        {
          kind: "p",
          text: `Pro is ${proPrice} per month today. If we change the price, we will email the address on your account at least 30 days before the change applies to you. The new price never applies to a period you have already paid for.`,
        },
        {
          kind: "p",
          text: "If you do not want to pay the new price, cancel before it takes effect and you will not be charged it. Continuing after that date means you accept it.",
        },
      ],
    },
    {
      id: "failed-payments",
      title: "7. Failed payments",
      blocks: [
        {
          kind: "p",
          text: "If a renewal fails — an expired card, insufficient funds, or a bank decline — our payment provider will retry it over the following days and email you. Your account stays on Pro during that grace period.",
        },
        {
          kind: "p",
          text: "If the payment still cannot be taken, the subscription ends and your account returns to the Free plan. Nothing is deleted: your history and shared links remain, and you can resubscribe at any time. We do not send an unpaid balance to collections and we do not charge a late fee.",
        },
      ],
    },
    {
      id: "taxes",
      title: "8. Taxes",
      blocks: [
        {
          kind: "p",
          text: "Prices are shown excluding tax. Where we are required to collect VAT, GST, sales tax, or a similar tax, our payment provider calculates it at checkout based on your location and shows it before you confirm. That amount is added to the price.",
        },
        {
          kind: "p",
          text: "You are responsible for any other tax that applies to you, and for giving accurate location and tax-identification details. If you are a business able to reclaim tax, the invoice in the billing portal is your record.",
        },
      ],
    },
    {
      id: "chargebacks",
      title: "9. Disputes and chargebacks",
      blocks: [
        {
          kind: "p",
          text: `If you think a charge is wrong, email ${LEGAL_CONTACT.support} first. We can almost always resolve it faster than a bank can, and a refund from us reaches you sooner than a chargeback would.`,
        },
        {
          kind: "p",
          text: "If you raise a chargeback with your bank instead, we may suspend Pro on the account while the bank investigates, since the funds are held during that process. We will not close your account or delete your data over a disputed charge, and we will provide the bank with an honest account of what happened. Where the dispute is resolved in your favour, that is the end of it — we will not re-bill you for the disputed period.",
        },
      ],
    },
    {
      id: "contact",
      title: "10. Getting help",
      blocks: [
        {
          kind: "table",
          head: ["Subject", "Address"],
          rows: [
            ["Billing questions, cancellations, refunds", LEGAL_CONTACT.support],
            ["Data deletion after cancelling", LEGAL_CONTACT.privacy],
            ["Formal notices about payment disputes", LEGAL_CONTACT.legal],
          ],
        },
        {
          kind: "p",
          text: `These billing terms form part of the ${LEGAL_SERVICE_NAME} Terms of Service. Where they say something more specific about payment than the Terms do, these terms govern that point. The English version is authoritative.`,
        },
      ],
    },
  ],
};
