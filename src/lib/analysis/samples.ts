import type { AnalysisResult, Finding, Locale, RiskLevel } from "@/lib/types";
import { prettyDomain } from "@/lib/utils";

type Bilingual = { en: string; ar: string };

interface FindingTemplate {
  category: Bilingual;
  title: Bilingual;
  description: Bilingual;
  severity: RiskLevel;
  quote?: Bilingual;
}

// A pool of realistic ToS/Privacy traps, written in both languages.
const TEMPLATES: FindingTemplate[] = [
  {
    category: { en: "Data Sharing", ar: "مشاركة البيانات" },
    title: {
      en: "Shares personal data with third-party advertisers",
      ar: "تشارك البيانات الشخصية مع معلنين خارجيين",
    },
    description: {
      en: "Your personal information — including behavior and device data — can be shared with advertising partners and affiliates for targeted marketing.",
      ar: "يمكن مشاركة معلوماتك الشخصية، بما في ذلك سلوكك وبيانات جهازك، مع شركاء الإعلانات والجهات التابعة لأغراض التسويق المستهدف.",
    },
    severity: "high",
    quote: {
      en: "We may share information with third-party partners for advertising and analytics purposes.",
      ar: "قد نشارك المعلومات مع شركاء خارجيين لأغراض الإعلان والتحليلات.",
    },
  },
  {
    category: { en: "Dispute Resolution", ar: "حل النزاعات" },
    title: {
      en: "Forced arbitration & class-action waiver",
      ar: "تحكيم إجباري والتنازل عن الدعاوى الجماعية",
    },
    description: {
      en: "You waive your right to sue in court or join a class action. Disputes must go through binding individual arbitration.",
      ar: "تتنازل عن حقك في رفع دعوى أمام المحكمة أو الانضمام إلى دعوى جماعية. يجب حل النزاعات عبر تحكيم فردي مُلزم.",
    },
    severity: "high",
    quote: {
      en: "You agree to resolve disputes through binding arbitration and waive any right to a jury trial or class action.",
      ar: "توافق على حل النزاعات عبر التحكيم المُلزم والتنازل عن أي حق في محاكمة أمام هيئة محلفين أو دعوى جماعية.",
    },
  },
  {
    category: { en: "Billing", ar: "الفوترة" },
    title: {
      en: "Auto-renews without clear reminder",
      ar: "تجديد تلقائي دون تذكير واضح",
    },
    description: {
      en: "Subscriptions renew automatically and you may be charged unless you cancel before the renewal date.",
      ar: "تتجدد الاشتراكات تلقائيًا وقد يتم خصم الرسوم منك ما لم تلغِ قبل تاريخ التجديد.",
    },
    severity: "medium",
    quote: {
      en: "Your subscription will automatically renew at the then-current price unless cancelled.",
      ar: "سيتم تجديد اشتراكك تلقائيًا بالسعر الساري آنذاك ما لم يتم إلغاؤه.",
    },
  },
  {
    category: { en: "Terms Changes", ar: "تغييرات الشروط" },
    title: {
      en: "Can change terms unilaterally at any time",
      ar: "يمكن تغيير الشروط من جانب واحد في أي وقت",
    },
    description: {
      en: "The company reserves the right to modify these terms whenever it wishes, and continued use counts as acceptance.",
      ar: "تحتفظ الشركة بالحق في تعديل هذه الشروط متى شاءت، ويُعد استمرارك في الاستخدام موافقة عليها.",
    },
    severity: "medium",
  },
  {
    category: { en: "Content License", ar: "ترخيص المحتوى" },
    title: {
      en: "Broad, perpetual license to your content",
      ar: "ترخيص واسع ودائم لمحتواك",
    },
    description: {
      en: "By posting, you grant a worldwide, royalty-free, perpetual license to use, reproduce, and adapt your content.",
      ar: "بمجرد النشر، فإنك تمنح ترخيصًا عالميًا دائمًا وخاليًا من الرسوم لاستخدام محتواك ونسخه وتعديله.",
    },
    severity: "high",
    quote: {
      en: "You grant us a perpetual, irrevocable, worldwide license to your content.",
      ar: "تمنحنا ترخيصًا دائمًا وغير قابل للإلغاء وعالميًا لمحتواك.",
    },
  },
  {
    category: { en: "Data Retention", ar: "الاحتفاظ بالبيانات" },
    title: {
      en: "Retains data after account deletion",
      ar: "الاحتفاظ بالبيانات بعد حذف الحساب",
    },
    description: {
      en: "Some of your data may be kept for an unspecified period even after you delete your account.",
      ar: "قد يتم الاحتفاظ ببعض بياناتك لفترة غير محددة حتى بعد حذف حسابك.",
    },
    severity: "medium",
  },
  {
    category: { en: "Liability", ar: "المسؤولية" },
    title: {
      en: "Broad limitation of liability",
      ar: "تحديد واسع للمسؤولية",
    },
    description: {
      en: "The service disclaims responsibility for most damages, limiting any payout to a token amount.",
      ar: "تتنصل الخدمة من المسؤولية عن معظم الأضرار، وتحدّ من أي تعويض إلى مبلغ رمزي.",
    },
    severity: "low",
  },
];

const SUMMARY: Record<RiskLevel, Bilingual> = {
  low: {
    en: "Overall these terms are fairly balanced, with only minor clauses worth noting.",
    ar: "بشكل عام، هذه الشروط متوازنة إلى حد ما، مع بنود بسيطة فقط تستحق الانتباه.",
  },
  medium: {
    en: "These terms contain several clauses that could work against you — read them before agreeing.",
    ar: "تحتوي هذه الشروط على عدة بنود قد تكون في غير صالحك — اقرأها قبل الموافقة.",
  },
  high: {
    en: "These terms are aggressive: they claim broad rights over your data and limit your legal options.",
    ar: "هذه الشروط صارمة: تطالب بحقوق واسعة على بياناتك وتحدّ من خياراتك القانونية.",
  },
};

function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

function pick<T>(arr: T[], seed: number, count: number): T[] {
  const out: T[] = [];
  const used = new Set<number>();
  let s = seed;
  while (out.length < count && used.size < arr.length) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const idx = s % arr.length;
    if (!used.has(idx)) {
      used.add(idx);
      out.push(arr[idx]);
    }
  }
  return out;
}

function localize(t: FindingTemplate, locale: Locale): Finding {
  return {
    category: t.category[locale],
    title: t.title[locale],
    description: t.description[locale],
    severity: t.severity,
    quote: t.quote ? t.quote[locale] : undefined,
  };
}

/**
 * Deterministic, realistic mock analysis for a given site + language.
 * The score/findings vary by domain so the demo feels dynamic, but the
 * same input always yields the same output.
 */
export function buildSampleAnalysis(
  input: string,
  locale: Locale,
): AnalysisResult {
  const domain = prettyDomain(input) || "the website";
  const seed = hash(domain);
  const score = 22 + (seed % 70); // 22..91
  const level: RiskLevel = score >= 67 ? "high" : score >= 34 ? "medium" : "low";
  const count = level === "high" ? 5 : level === "medium" ? 4 : 2;

  // Bias selection toward the matching severity for a coherent report.
  const ordered = [...TEMPLATES].sort((a, b) => {
    const rank = (s: RiskLevel) =>
      s === level ? 0 : s === "medium" ? 1 : 2;
    return rank(a.severity) - rank(b.severity);
  });
  const chosen = pick(ordered, seed, count).map((t) => localize(t, locale));

  const summaryBase = SUMMARY[level][locale];
  const summary =
    locale === "ar"
      ? `${domain}: ${summaryBase}`
      : `${domain}: ${summaryBase}`;

  return { toxicity_score: score, summary, findings: chosen };
}
