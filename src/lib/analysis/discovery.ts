import * as cheerio from "cheerio";

const USER_AGENT =
  "Mozilla/5.0 (compatible; RedFlagAI/1.0; +https://redflag.ai/bot)";

// Link cues in English and Arabic for terms / privacy / legal documents.
const KEYWORDS = [
  "terms of service",
  "terms and conditions",
  "terms & conditions",
  "terms of use",
  "terms",
  "tos",
  "privacy policy",
  "privacy",
  "legal",
  "eula",
  "user agreement",
  "agreement",
  "cookie policy",
  "cookies",
  "conditions",
  // Arabic
  "شروط الخدمة",
  "الشروط والأحكام",
  "الشروط",
  "شروط",
  "الأحكام",
  "سياسة الخصوصية",
  "الخصوصية",
  "خصوصية",
  "قانوني",
  "اتفاقية",
  "سياسة ملفات تعريف الارتباط",
];

/** Normalize loose user input into a fully-qualified URL, or null if invalid. */
export function normalizeUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** True when a URL path itself already points at a legal document. */
export function looksLikeLegalDoc(url: string): boolean {
  return /(terms|tos|privacy|legal|eula|policy|agreement|conditions|cookie|شروط|الأحكام|خصوصي|قانوني|اتفاقية|سياسة)/i.test(
    url,
  );
}

function scoreCandidate(haystack: string): number {
  let score = 0;
  for (const kw of KEYWORDS) {
    if (haystack.includes(kw)) score += 1;
  }
  if (/privacy|خصوصي/i.test(haystack)) score += 3;
  if (/terms|شروط|الأحكام/i.test(haystack)) score += 3;
  if (/legal|قانوني/i.test(haystack)) score += 1;
  return score;
}

/**
 * Fetch a site's HTML and rank its outbound links by how likely each is to be
 * a Terms/Privacy/Legal document. Returns the best few, highest first.
 */
export async function discoverLegalUrls(baseUrl: string): Promise<string[]> {
  let html: string;
  try {
    const res = await fetch(baseUrl, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return [];
    html = await res.text();
  } catch {
    return [];
  }

  const $ = cheerio.load(html);
  const scored = new Map<string, number>();

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;

    let abs: string;
    try {
      abs = new URL(href, baseUrl).toString();
    } catch {
      return;
    }
    if (!/^https?:\/\//i.test(abs)) return;

    const text = ($(el).text() || "").toLowerCase().replace(/\s+/g, " ").trim();
    const haystack = `${text} ${decodeURIComponent(abs).toLowerCase()}`;
    const score = scoreCandidate(haystack);
    if (score > 0) {
      scored.set(abs, Math.max(scored.get(abs) ?? 0, score));
    }
  });

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([url]) => url)
    .slice(0, 5);
}
