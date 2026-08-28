import { describe, it, expect } from "vitest";
import { fold, scoreLegalCues, hasLegalCue } from "@/lib/analysis/lexicon";
import {
  looksLikeLegalDoc,
  looksLikeLegalTarget,
  rankCandidates,
  discoverLegalDoc,
} from "@/lib/analysis/discovery";
import { looksLikeLegalText } from "@/lib/analysis/validate";
import { parseEffectiveDate } from "@/lib/analysis/versioning";

describe("fold", () => {
  it("strips Latin diacritics and lowercases", () => {
    expect(fold("Gizlilik Politikası")).toBe("gizlilik politikasi");
    expect(fold("Términos y Condiciones")).toBe("terminos y condiciones");
    expect(fold("Datenschutzerklärung")).toBe("datenschutzerklarung");
    expect(fold("Confidentialité")).toBe("confidentialite");
  });

  it("folds letters that have no combining-mark decomposition", () => {
    expect(fold("Polityka prywatności")).toBe("polityka prywatnosci");
    expect(fold("Vilkår")).toBe("vilkar");
    expect(fold("Geschäftsbedingungen")).toBe("geschaftsbedingungen");
  });

  it("leaves non-Latin scripts intact", () => {
    // Decomposing these would destroy the word rather than normalize it.
    for (const text of ["الشروط والأحكام", "शर्तें", "ข้อกำหนด", "תנאי שימוש"]) {
      expect(fold(text)).toBe(text.toLowerCase());
    }
  });
});

describe("looksLikeLegalDoc — localized slugs", () => {
  it.each([
    // The URL that started this: a Turkish privacy policy.
    "https://www.hosting.com.tr/sozlesmeler/gizlilik/",
    "https://example.com.tr/kullanim-kosullari",
    "https://example.com.tr/kvkk",
    "https://example.de/datenschutzerklaerung",
    "https://example.de/agb",
    "https://example.fr/mentions-legales",
    "https://example.fr/cgu",
    "https://example.es/politica-de-privacidad",
    "https://example.com.br/termos-de-uso",
    "https://example.it/termini-e-condizioni",
    "https://example.nl/algemene-voorwaarden",
    "https://example.pl/polityka-prywatnosci",
    "https://example.se/integritetspolicy",
    "https://example.fi/kayttoehdot",
    "https://example.ru/политика-конфиденциальности",
    "https://example.gr/οροι-χρησης",
    "https://example.co.id/kebijakan-privasi",
    "https://example.vn/dieu-khoan-su-dung",
    "https://example.co.th/ข้อกำหนด",
    "https://example.cn/服务条款",
    "https://example.jp/利用規約",
    "https://example.kr/이용약관",
    "https://example.co.il/תנאי-שימוש",
    "https://example.in/गोपनीयता-नीति",
  ])("true for %s", (url) => {
    expect(looksLikeLegalDoc(url)).toBe(true);
  });

  it.each([
    "https://example.com.tr/hakkimizda", // "about us"
    "https://example.de/ueber-uns",
    "https://example.com/photos", // "tos" must not match inside a word
    "https://example.com/flagbearer", // "agb" must not match inside a word
    "https://example.com/help",
  ])("false for %s", (url) => {
    expect(looksLikeLegalDoc(url)).toBe(false);
  });

  it("sees through percent-encoded non-Latin paths", () => {
    // new URL().pathname re-encodes these; the cue check has to decode first.
    const encoded = new URL("https://example.com.tr/gizlilik-politikası").toString();
    expect(encoded).toContain("%"); // guard: the URL really is encoded
    expect(looksLikeLegalTarget(encoded)).toBe(true);
  });

  it("still rejects a localized soft-404", () => {
    expect(looksLikeLegalTarget("https://example.com.tr/404?from=/gizlilik")).toBe(
      false,
    );
  });
});

describe("scoreLegalCues — tiering across languages", () => {
  it("ranks terms above privacy above generic legal, per language", () => {
    const rows: Array<[string, string, string]> = [
      ["terms of service", "privacy policy", "legal"],
      ["kullanım koşulları", "gizlilik politikası", "yasal"],
      ["Nutzungsbedingungen", "Datenschutzerklärung", "Impressum"],
      ["Conditions Générales", "Politique de confidentialité", "Mentions légales"],
      ["利用規約", "プライバシーポリシー", "法的"],
      ["الشروط والأحكام", "سياسة الخصوصية", "قانوني"],
    ];
    for (const [terms, privacy, legal] of rows) {
      expect(scoreLegalCues(terms)).toBeGreaterThan(scoreLegalCues(privacy));
      expect(scoreLegalCues(privacy)).toBeGreaterThan(scoreLegalCues(legal));
      expect(scoreLegalCues(legal)).toBeGreaterThan(0);
    }
  });

  it("gives non-legal links a zero score in every language", () => {
    for (const text of ["hakkımızda", "über uns", "sobre nosotros", "会社概要", "من نحن"]) {
      expect(scoreLegalCues(text)).toBe(0);
    }
  });

  it("does not let a privacy link collect the generic policy bonus too", () => {
    // Regression: stacking the tier bonuses made "Privacy Policy" outrank
    // "Terms of Service", inverting the product's primary target.
    expect(scoreLegalCues("Terms of Service https://x.com/terms")).toBeGreaterThan(
      scoreLegalCues("Privacy Policy https://x.com/privacy"),
    );
  });
});

describe("rankCandidates — localized footers", () => {
  it("picks the Turkish terms link over privacy and cookies", () => {
    const ranked = rankCandidates([
      { url: "https://x.com.tr/cerez-politikasi", text: "Çerez Politikası" },
      { url: "https://x.com.tr/gizlilik", text: "Gizlilik Politikası" },
      { url: "https://x.com.tr/kullanim-kosullari", text: "Kullanım Koşulları" },
      { url: "https://x.com.tr/hakkimizda", text: "Hakkımızda" },
    ]);
    expect(ranked[0]).toBe("https://x.com.tr/kullanim-kosullari");
    expect(ranked).not.toContain("https://x.com.tr/hakkimizda");
  });

  it("picks the Japanese terms link over privacy", () => {
    const ranked = rankCandidates([
      { url: "https://x.jp/privacy", text: "プライバシーポリシー" },
      { url: "https://x.jp/kiyaku", text: "利用規約" },
      { url: "https://x.jp/company", text: "会社概要" },
    ]);
    expect(ranked[0]).toBe("https://x.jp/kiyaku");
    expect(ranked).not.toContain("https://x.jp/company");
  });
});

describe("discoverLegalDoc — trustInput", () => {
  // Both cases resolve on rung 1, so no network call is made.
  const turkish = "https://www.hosting.com.tr/sozlesmeler/gizlilik/";

  it("accepts a localized legal URL on the direct rung", async () => {
    const result = await discoverLegalDoc(turkish, {
      lookupRegistry: async () => null,
    });
    expect(result?.rung).toBe("direct");
    expect(result?.canonicalUrl).toBe(turkish);
  });

  it("trusts a pasted URL whose path carries no recognizable cue", async () => {
    const opaque = "https://example.com/p/9f2c1a";
    const result = await discoverLegalDoc(opaque, {
      trustInput: true,
      lookupRegistry: async () => null,
    });
    expect(result?.rung).toBe("direct");
    expect(result?.candidates).toEqual([opaque]);
  });

  it("keeps the curated URL as a backup behind a trusted paste", async () => {
    const opaque = "https://example.com/p/9f2c1a";
    const curated = "https://example.com/legal/terms";
    const result = await discoverLegalDoc(opaque, {
      trustInput: true,
      lookupRegistry: async () => curated,
    });
    expect(result?.candidates).toEqual([opaque, curated]);
  });
});

describe("looksLikeLegalText — non-English policies", () => {
  const filler = (unit: string) => unit.repeat(80);

  it("accepts a Turkish privacy policy", () => {
    const turkish = [
      "Gizlilik Politikası",
      "Kişisel verilerinizin işlenmesine ilişkin aydınlatma metni (KVKK).",
      "Şirket, hizmetleri değiştirme hakkını saklı tutar.",
      "Üçüncü kişilere veri aktarımı açık rıza ile yapılır.",
      "Uyuşmazlık halinde yetkili mahkeme İstanbul mahkemeleridir.",
      "Sorumluluk sınırlarımız işbu sözleşmede belirtilmiştir.",
      filler("Bu bir doldurma metnidir. "),
    ].join("\n");
    const verdict = looksLikeLegalText(turkish);
    expect(verdict.ok).toBe(true);
    expect(verdict.signals).toBeGreaterThanOrEqual(3);
  });

  it("accepts a German terms document", () => {
    const german = [
      "Allgemeine Geschäftsbedingungen",
      "Mit der Nutzung stimmen Sie zu.",
      "Datenschutzerklärung und personenbezogene Daten nach DSGVO.",
      "Haftungsbeschränkung: keine Haftung für indirekte Schäden.",
      "Anwendbares Recht und Gerichtsstand ist Berlin.",
      "Geistiges Eigentum und Urheberrecht bleiben vorbehalten.",
      filler("Dies ist ein Fülltext. "),
    ].join("\n");
    expect(looksLikeLegalText(german).ok).toBe(true);
  });

  it("accepts a shorter Japanese policy under the CJK length floor", () => {
    const japanese = [
      "利用規約",
      "本サービスの利用により、お客様は本規約に同意したものとみなされます。",
      "プライバシーポリシーおよび個人情報の取扱いについて。",
      "免責事項：当社は間接的な損害について責任を負いません。",
      "準拠法および管轄裁判所は東京地方裁判所とします。",
      "知的財産権は当社に帰属します。",
      "これは本文の続きです。".repeat(40),
    ].join("\n");
    const verdict = looksLikeLegalText(japanese);
    expect(verdict.ok).toBe(true);
    expect(japanese.trim().length).toBeLessThan(1200); // the old floor rejected this
  });

  it("rejects a Turkish soft-404", () => {
    const soft404 = [
      "Sayfa bulunamadı",
      "Aradığınız sayfa taşınmış olabilir.",
      "Gizlilik Politikası",
      "Kullanım Koşulları",
      filler("Bu bir doldurma metnidir. "),
    ].join("\n");
    const verdict = looksLikeLegalText(soft404);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toBe("error_page");
  });

  it("rejects a German soft-error page", () => {
    const german = [
      "Seite nicht gefunden",
      "Ein Fehler ist aufgetreten. Bitte versuchen Sie es später erneut.",
      filler("Dies ist ein Fülltext. "),
    ].join("\n");
    expect(looksLikeLegalText(german).reason).toBe("error_page");
  });
});

describe("parseEffectiveDate — localized labels and formats", () => {
  it.each([
    ["Son güncelleme: 15 Ocak 2025", "2025-01-15"],
    ["Yürürlük tarihi: 01.03.2025", "2025-03-01"],
    ["Letzte Aktualisierung: 15. Januar 2025", "2025-01-15"],
    ["Dernière mise à jour : 15 janvier 2025", "2025-01-15"],
    ["Última actualización: 15 de enero de 2025", "2025-01-15"],
    ["Ultima atualizacao: 15 de janeiro de 2025", "2025-01-15"],
    ["Ultimo aggiornamento: 15 gennaio 2025", "2025-01-15"],
    ["Laatst bijgewerkt: 15 januari 2025", "2025-01-15"],
    ["Senast uppdaterad: 15 januari 2025", "2025-01-15"],
    ["Последнее обновление: 15 января 2025", "2025-01-15"],
    ["Ostatnia aktualizacja: 2025-01-15", "2025-01-15"],
    ["最后更新：2025年1月15日", "2025-01-15"],
    ["最終更新日: 2025年1月15日", "2025-01-15"],
    ["시행일: 2025년 1월 15일", "2025-01-15"],
    ["Terakhir diperbarui: 15 Januari 2025", "2025-01-15"],
    ["อัปเดตล่าสุด: 2025-01-15", "2025-01-15"],
  ])("parses %s", (text, expected) => {
    expect(parseEffectiveDate(text)).toBe(expected);
  });

  it("parses Thai digits in a localized date", () => {
    expect(parseEffectiveDate("อัปเดตล่าสุด: ๑๕/๐๑/๒๐๒๕")).toBe("2025-01-15");
  });

  it("does not mistake a year-first dotted date for a day-first one", () => {
    expect(parseEffectiveDate("最終更新日: 2025.01.15")).toBe("2025-01-15");
  });
});

describe("hasLegalCue", () => {
  it("is the shared entry point behind looksLikeLegalDoc", () => {
    expect(hasLegalCue("/sozlesmeler/gizlilik")).toBe(true);
    expect(hasLegalCue("/hakkimizda")).toBe(false);
  });
});
