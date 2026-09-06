/**
 * Multilingual legal-document vocabulary — the single source of truth for
 * "does this URL, anchor, or page body look like Terms or a Privacy Policy?".
 *
 * Discovery (URL/anchor cues) and validation (page-body cues) both read from
 * here, so adding a language lights up the whole pipeline at once instead of
 * requiring parallel edits to two regex blocks that then drift apart.
 *
 * Pure and dependency-free so it can be unit-tested without network access.
 */

// --- text folding ------------------------------------------------------------

// Letters whose "plain" form isn't reachable by stripping combining marks:
// Turkish dotless i, Polish ł, Scandinavian ø/æ, Croatian đ, German ß, …
const CHAR_FOLD: Record<string, string> = {
  "ı": "i",
  "ł": "l",
  "ø": "o",
  "đ": "d",
  "ð": "d",
  "þ": "th",
  "æ": "ae",
  "œ": "oe",
  "ß": "ss",
  "ħ": "h",
};

/**
 * Normalize text for cue matching: lowercase, strip combining marks from
 * **Latin-script** letters, then flatten slug punctuation to single spaces so a
 * path and a link label reduce to the same shape ("terms-of-service" and
 * "Terms of Service" both become "terms of service").
 *
 * The Latin restriction on mark-stripping is deliberate. Arabic, Devanagari,
 * Hebrew and Thai encode meaning in their combining marks — decomposing شَرط or
 * शर्तें would shred the word rather than normalize it. Those scripts are
 * matched verbatim, so their cues below are stored in the exact form they appear
 * on the page.
 */
export function fold(input: string): string {
  const lower = input
    .toLowerCase()
    .replace(/[ıłøđðþæœßħ]/g, (c) => CHAR_FOLD[c] ?? c);
  const unaccented = lower.replace(/\p{Script=Latin}\p{Mn}*/gu, (seq) =>
    seq.normalize("NFD").replace(/\p{Mn}+/gu, ""),
  );
  // Apostrophes are deliberately preserved: body-signal patterns below match
  // English contractions ("doesn't exist", "couldn't find").
  return unaccented.replace(/[-_+./\\:|,;()[\]{}«»–—]+/g, " ");
}

/** Percent-decode when possible; non-encoded and malformed input pass through. */
export function safeDecode(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

// --- URL / anchor cues -------------------------------------------------------
// Every entry is already folded (no diacritics, lowercase). Grouped by concept
// because scoring weights "terms" above "privacy" above generic "legal".
// Slug spellings matter as much as prose: sites write both "sözleşmeler" in a
// link label and "sozlesmeler" in the path.

/** Terms of service / user agreement, in the languages we support. */
export const TERMS_CUES: string[] = [
  // English
  "terms", "tos", "eula", "user agreement", "user-agreement", "conditions",
  "terms of service", "terms and conditions", "terms of use",
  // Spanish / Portuguese
  "terminos", "termos", "condiciones", "condicoes", "contrato", "contratos",
  // French
  "conditions generales", "conditions d'utilisation", "cgu", "cgv",
  // German
  "agb", "nutzungsbedingungen", "geschaftsbedingungen", "bedingungen",
  // Italian
  "termini", "condizioni",
  // Dutch
  "voorwaarden", "algemene voorwaarden",
  // Turkish
  "sartlar", "kosullar", "kullanim kosullari", "sozlesme", "sozlesmeler",
  "hukumler", "uyelik sozlesmesi",
  // Polish / Czech / Slovak
  "regulamin", "warunki", "podminky", "obchodni podminky",
  // Romanian / Hungarian
  "termeni", "termeni si conditii", "feltetelek", "aszf",
  // Swedish / Norwegian / Danish / Finnish
  "villkor", "anvandarvillkor", "vilkar", "betingelser", "kayttoehdot", "ehdot",
  // Indonesian / Malay / Vietnamese
  "syarat", "ketentuan", "terma", "dieu khoan", "dieu-khoan",
  // Russian / Ukrainian — stems, because Slavic case endings vary
  // ("условия"/"условиях", "соглашение"/"соглашения").
  "услови", "соглашени", "оферта", "умови", "угода",
  // Greek
  "οροι", "ορους", "ορων",
  // Arabic / Persian / Hebrew
  "شروط", "الشروط", "حكام", "شرایط", "قوانین", "תנאים", "תנאי",
  // Hindi / Thai
  "नियम", "शर्त", "ข้อกำหนด", "เงื่อนไข",
  // Chinese / Japanese / Korean
  "条款", "條款", "服务条款", "服務條款", "使用条款", "用户协议", "用戶協議",
  "利用規約", "規約", "이용약관", "약관",
];

/** Privacy policy / personal-data notice. */
export const PRIVACY_CUES: string[] = [
  // English
  "privacy", "privacy policy", "privacy notice", "data protection",
  // Romance
  "privacidad", "privacidade", "confidentialite", "riservatezza",
  "aviso de privacidad", "politica de privacidad",
  // German / Dutch
  "datenschutz", "datenschutzerklarung", "privacybeleid", "privacyverklaring",
  // Turkish
  "gizlilik", "gizlilik politikasi", "kisisel veri", "kvkk", "aydinlatma metni",
  // Slavic — stems, because case endings vary across the phrase
  "prywatnosc", "polityka prywatnosci", "soukromi",
  "ochrana osobnich udaju", "конфиденциальн", "конфіденційн", "приватност",
  // Romanian / Hungarian / Greek
  "confidentialitate", "adatvedelem", "adatkezelesi", "απορρητου", "ιδιωτικοτητα",
  // Nordic
  "integritetspolicy", "integritet", "personvern", "privatliv", "tietosuoja",
  // Asian (Latin script)
  "privasi", "kerahasiaan", "kebijakan privasi", "quyen rieng tu",
  "quyen-rieng-tu", "bao mat",
  // Arabic / Persian / Hebrew
  "خصوصي", "الخصوصية", "حریم خصوصی", "پرایوسی", "פרטיות", "מדיניות פרטיות",
  // Hindi / Thai
  "गोपनीयता", "ความเป็นส่วนตัว",
  // CJK
  "隐私", "隱私", "隐私政策", "個人情報", "个人信息",
  "プライバシー", "개인정보", "개인정보처리방침",
];

/** Generic "legal" / "policy" landing pages — weakest signal of the three. */
export const LEGAL_CUES: string[] = [
  // English
  "legal", "policy", "policies", "agreement", "disclaimer", "imprint",
  // Romance / Germanic
  "aviso legal", "mentions legales", "juridique", "legale", "note legali",
  "juridico", "juridisch", "rechtliches", "impressum", "juridisk", "retningslinjer",
  // Turkish / Slavic / other
  "yasal", "politika", "prawne", "pravni", "правов", "правила", "juridic",
  "jogi", "νομικα", "πολιτικη", "hukum", "peraturan", "phap ly",
  // Arabic / Persian / Hebrew / Hindi / Thai
  "قانوني", "اتفاقية", "سياسة", "حقوقی", "משפטי", "कानूनी", "नीति", "นโยบาย",
  // CJK
  "法律", "协议", "協議", "方针", "方針", "규정", "정책", "法的",
];

/** Cookie policies — often the only legal page a small site links. */
export const COOKIE_CUES: string[] = [
  "cookie", "cookies", "cookie policy", "cookiebeleid", "cookie-richtlinie",
  "cerez", "cerez politikasi", "ciasteczka", "kakor", "evasteet", "sushki",
  "куки", "файлы cookie", "ملفات تعريف الارتباط", "كوكيز",
  "クッキー", "쿠키", "cookie声明",
];

/** Everything, for plain "is this legal-ish at all" checks. */
export const ALL_CUES: string[] = dedupe([
  ...TERMS_CUES,
  ...PRIVACY_CUES,
  ...LEGAL_CUES,
  ...COOKIE_CUES,
]);

// Cues go through `fold` too, so a hyphenated slug and a spaced label collapse to
// the same shape on both sides of the comparison. Deduped afterwards because the
// folding makes several spellings identical ("dieu khoan" / "dieu-khoan").
function dedupe(cues: string[]): string[] {
  return [...new Set(cues.map((c) => fold(c).trim()))].filter(Boolean);
}

// --- cue matching ------------------------------------------------------------

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Build one alternation regex from a cue list.
 *
 * Short all-ASCII cues get letter boundaries so "tos" no longer fires on
 * "/photos" and "agb" not on "/flagbearer" — a real false-positive class in the
 * previous single-regex implementation. Longer and non-Latin cues match as
 * plain substrings: CJK has no word delimiters to anchor against, and a
 * multi-letter phrase is specific enough on its own.
 */
function buildCueRegex(cues: string[]): RegExp {
  const parts = cues.map((cue) => {
    const escaped = escapeRe(cue);
    const short = /^[a-z]{1,4}$/.test(cue);
    return short ? `(?<![a-z])${escaped}(?![a-z])` : escaped;
  });
  // Longest-first so the widest phrase wins when cues nest ("terms of service"
  // before "terms"); irrelevant for `test`, but keeps `match` results useful.
  parts.sort((a, b) => b.length - a.length);
  return new RegExp(parts.join("|"), "u");
}

// Built once at module load — these regexes are hot (every candidate link on
// every scan runs through them). Each list is folded first so the patterns are in
// the same shape as the text they'll be tested against.
const ALL_CUE_RE = buildCueRegex(ALL_CUES);
const TERMS_CUE_RE = buildCueRegex(dedupe(TERMS_CUES));
const PRIVACY_CUE_RE = buildCueRegex(dedupe(PRIVACY_CUES));
const LEGAL_CUE_RE = buildCueRegex(dedupe(LEGAL_CUES));

/** True when folded text contains any legal cue in any supported language. */
export function hasLegalCue(text: string): boolean {
  return ALL_CUE_RE.test(fold(safeDecode(text)));
}

// Tier bonuses. Only the highest matching tier is awarded, and the gaps are wide
// enough that no amount of keyword breadth can promote a lower tier past a
// higher one. Stacking them instead (the earlier behaviour) let a "Privacy
// Policy" link collect both the privacy *and* the generic "policy" bonus and
// thereby outscore "Terms of Service", which is the opposite of what we want.
const TIER_TERMS = 30;
const TIER_PRIVACY = 15;
const TIER_LEGAL = 3;

/**
 * Weighted keyword score for a candidate link's anchor-text + URL haystack.
 * Terms outrank privacy, which outranks a generic legal/cookie page, matching
 * the product's primary target. Distinct cue matches add breadth on top, which
 * is what separates candidates *within* a tier.
 */
export function scoreLegalCues(haystack: string): number {
  const text = fold(safeDecode(haystack));
  let score = 0;
  for (const cue of ALL_CUES) if (text.includes(cue)) score += 1;
  if (score === 0) return 0;

  if (TERMS_CUE_RE.test(text)) score += TIER_TERMS;
  else if (PRIVACY_CUE_RE.test(text)) score += TIER_PRIVACY;
  else if (LEGAL_CUE_RE.test(text)) score += TIER_LEGAL;
  return score;
}

// --- page-body signals -------------------------------------------------------
// Clause-level cues that appear in a *real* policy, not just a link to one.
// Matched as distinct groups so repetition of one phrase can't inflate the
// count — only genuine topical breadth does. Latin-script entries are matched
// against folded text, so they are written without diacritics.

/** Legal-clause markers, grouped by topic across all supported languages. */
export const BODY_LEGAL_SIGNALS: RegExp[] = [
  // --- English ---
  /terms of (service|use)|terms and conditions/,
  /user agreement|end[- ]user agreement|eula/,
  /privacy (policy|notice)/,
  /you agree|by (using|accessing)|acceptance of/,
  /governing law|jurisdiction|venue/,
  /arbitrat/,
  /class action|class[- ]wide/,
  /limitation of liability|limit(ed)? our liability|no liability/,
  /indemnif/,
  /warrant(y|ies)|as is/,
  /intellectual property|copyright|trademark/,
  /terminat(e|ion)|suspend your account/,
  /we reserve the right|at our (sole )?discretion/,
  /personal (data|information)|we collect/,
  /third part(y|ies)/,
  /subscription|auto[- ]?renew|automatically renew|billing/,
  /retention|retain your/,
  /license to (use|your)|you grant/,
  // --- Turkish ---
  /kullanim kosullari|uyelik sozlesmesi|isbu sozlesme/,
  /gizlilik politikasi|kisisel veri|aydinlatma metni|kvkk/,
  /sorumluluk|sorumlu tutulamaz|feragat/,
  /yetkili mahkeme|uygulanacak hukuk|uyusmazlik|tahkim/,
  /fikri mulkiyet|telif hakki|marka/,
  /degistirme hakkini sakli|hakkini sakli tutar|feshedebilir|iptal edebilir/,
  /ucuncu kisi|ucuncu taraf|veri sorumlusu|acik riza/,
  // --- Spanish / Portuguese ---
  /terminos y condiciones|condiciones de uso|termos de uso|termos e condicoes/,
  /politica de privacidad|politica de privacidade|datos personales|dados pessoais/,
  /limitacion de responsabilidad|limitacao de responsabilidade|nos reservamos el derecho|reservamo-nos o direito/,
  /legislacion aplicable|lei aplicavel|jurisdiccion|foro competente|arbitraje|arbitragem/,
  /propiedad intelectual|propriedade intelectual|derechos de autor|direitos autorais/,
  // --- French ---
  /conditions generales|conditions d'utilisation|vous acceptez/,
  /politique de confidentialite|donnees (a caractere )?personnel/,
  /limitation de responsabilite|declinons toute responsabilite/,
  /droit applicable|tribunaux competents|juridiction/,
  /propriete intellectuelle|droit d'auteur/,
  // --- German ---
  /allgemeine geschaftsbedingungen|nutzungsbedingungen|sie stimmen zu/,
  /datenschutzerklarung|personenbezogene daten|dsgvo/,
  /haftungsbeschrankung|keine haftung|haftungsausschluss/,
  /anwendbares recht|gerichtsstand|schiedsverfahren/,
  /geistiges eigentum|urheberrecht/,
  // --- Italian ---
  /termini e condizioni|condizioni d'uso|condizioni generali|accetti/,
  /informativa sulla privacy|dati personali|trattamento dei dati/,
  /limitazione di responsabilita|nessuna responsabilita/,
  /ci riserviamo il diritto|a nostra discrezione/,
  /foro competente|legge applicabile|proprieta intellettuale/,
  // --- Dutch ---
  /algemene voorwaarden|gebruiksvoorwaarden|u gaat ermee akkoord/,
  /privacybeleid|persoonsgegevens|verwerking van gegevens/,
  /aansprakelijkheid|niet aansprakelijk/,
  /wij behouden ons het recht|naar eigen inzicht/,
  /toepasselijk recht|bevoegde rechter|intellectuele eigendom/,
  // --- Russian / Ukrainian ---
  /пользовательское соглашение|условия использования|вы соглашаетесь/,
  /политика конфиденциальности|персональных данных|обработк[аи] данных/,
  /ответственност|отказ от ответственности/,
  /оставляем за собой право|по нашему усмотрению/,
  /применимое право|подсудност|арбитраж/,
  /интеллектуальной собственности|авторск(ое|их) прав/,
  /умови користування|політика конфіденційності|персональних даних/,
  // --- Polish ---
  /regulamin|warunki korzystania|akceptujesz/,
  /polityka prywatnosci|dane osobowe|rodo/,
  /odpowiedzialnosc|nie ponosimy odpowiedzialnosci/,
  /zastrzegamy sobie prawo|prawo wlasciwe|wlasnosc intelektualna/,
  // --- Czech / Romanian / Hungarian / Greek ---
  /obchodni podminky|podminky uziti|ochrana osobnich udaju|odpovednost/,
  /termeni si conditii|politica de confidentialitate|date personale|raspundere/,
  /altalanos szerzodesi feltetelek|adatkezelesi tajekoztato|szemelyes adatok|felelosseg/,
  /οροι χρησης|πολιτικη απορρητου|προσωπικα δεδομενα|ευθυν/,
  // --- Nordic ---
  /anvandarvillkor|allmanna villkor|du godkanner/,
  /integritetspolicy|personuppgifter|behandling av personuppgifter/,
  /ansvarsbegransning|inget ansvar|vi forbehaller oss ratten/,
  /brukervilkar|vilkar for bruk|personvernerklaring|personopplysninger/,
  /erstatningsansvar|vi forbeholder oss retten|gjeldende lov/,
  /kayttoehdot|tietosuojakaytanto|henkilotietoj|vastuunrajoitus/,
  // --- Indonesian / Malay ---
  /syarat dan ketentuan|ketentuan penggunaan|anda menyetujui/,
  /kebijakan privasi|data pribadi|pemrosesan data/,
  /tanggung jawab|tidak bertanggung jawab|kami berhak/,
  /hukum yang berlaku|kekayaan intelektual|hak cipta/,
  /terma dan syarat|dasar privasi|maklumat peribadi|liabiliti/,
  // --- Vietnamese ---
  /dieu khoan (su dung|dich vu)|ban dong y/,
  /chinh sach bao mat|thong tin ca nhan|xu ly du lieu/,
  /trach nhiem|khong chiu trach nhiem|chung toi co quyen/,
  /luat ap dung|quyen so huu tri tue|ban quyen/,
  // --- Thai ---
  /ข้อกำหนดและเงื่อนไข|เงื่อนไขการใช้|ท่านยอมรับ/,
  /นโยบายความเป็นส่วนตัว|ข้อมูลส่วนบุคคล/,
  /ความรับผิด|ไม่รับผิดชอบ|ขอสงวนสิทธิ/,
  /กฎหมายที่ใช้บังคับ|ทรัพย์สินทางปัญญา/,
  // --- Hindi ---
  /सेवा की शर्तें|उपयोग की शर्तें|आप सहमत/,
  /गोपनीयता नीति|व्यक्तिगत जानकारी|व्यक्तिगत डेटा/,
  /दायित्व|जिम्मेदार नहीं|हम अधिकार सुरक्षित/,
  /लागू कानून|बौद्धिक संपदा/,
  // --- Arabic ---
  /الشروط|حكام/,
  /الخصوصية|خصوصية/,
  /المسؤولية/,
  /التحكيم/,
  /البيانات الشخصية|المعلومات الشخصية/,
  /يحق لنا|نحتفظ بالحق/,
  /توافق على|بموجب استخدامك/,
  /الملكية الفكرية|حقوق النشر/,
  // --- Persian ---
  /شرایط استفاده|قوانین و مقررات|شما موافقت/,
  /حریم خصوصی|اطلاعات شخصی/,
  /مسئولیت|هیچ مسئولیتی/,
  /قانون حاکم|مالکیت معنوی|حق نشر/,
  // --- Hebrew ---
  /תנאי שימוש|תקנון|אתה מסכים/,
  /מדיניות פרטיות|מידע אישי|פרטים אישיים/,
  /אחריות|איננו אחראים|אנו שומרים על הזכות/,
  /הדין החל|קניין רוחני|זכויות יוצרים/,
  // --- Chinese / Japanese / Korean ---
  // Grouped by topic across all three languages rather than one group per
  // language: the breadth count only works if each group is a distinct clause
  // type, and a lumped-per-language group would let a full policy score 1.
  /服务条款|服務條款|使用条款|用户协议|用戶協議|利用規約|이용약관|약관/,
  /您同意|に同意|同意したものとみなされます|동의합니다|동의한 것으로/,
  /隐私政策|隱私權政策|个人信息|個人資料|個人情報|プライバシーポリシー|개인정보/,
  /责任限制|責任限制|免责声明|免責聲明|免責事項|責任を負いません|책임의 제한|면책/,
  /保留权利|保留權利|権利を留保|권리를 보유|변경할 권리/,
  /适用法律|適用法律|準拠法|管辖|管轄|仲裁|관할|준거법/,
  /知识产权|知識產權|知的財産|지식재산|지적재산/,
  /终止|終止|解约|解約|계약 해지|이용 제한/,
];

/**
 * Cues that a page is an error screen, bot wall, or consent gate rather than
 * the document itself. Multilingual for the same reason as the signals: a
 * Turkish or Japanese soft-404 has to be rejected too, or we spend an AI call
 * confidently summarizing "page not found".
 *
 * Every cue has to earn its place, because {@link looksLikeLegalText} treats a
 * single match as disqualifying unless the page is *densely* legal — so a cue
 * that fires on ordinary policy prose silently hides real documents. A registry
 * sweep caught three doing exactly that; see validate.test.ts for the pages.
 * Keep new cues anchored to wording that only appears when the page has failed.
 */
export const BODY_ERROR_CUES: RegExp[] = [
  // --- English ---
  /page not found|page doesn['’]?t exist|page does not exist|no such page/,
  /we (couldn['’]?t|can['’]?t|cannot|could not|are unable to) find/,
  /(couldn['’]?t|can['’]?t|cannot|could not) find (the |that |this )?(page|url|address)/,
  // A bare status code proves nothing: policies quote money ("500 EUR"), file
  // counts ("500 000 files") and street addresses ("oficina 404"). Only a code
  // standing next to error wording means the page itself failed.
  /\b(error|err|http|status|code) (404|410|500|502|503)\b/,
  /\b(404|410|500|502|503) (error|not found|page not found|internal server|bad gateway|service unavailable)/,
  /couldn['’]?t load|could not load|failed to load|try refreshing/,
  /got tripped up|something went wrong|an error occurred/,
  // "Manage cookies" is a footer control that sits on real policies as often as
  // on consent gates, so only wording that gates the page counts.
  /cookie consent|accept all cookies|before you continue/,
  /enable javascript|javascript is (disabled|required)/,
  /access denied|are you a (robot|human)|verify you are human|unusual traffic/,
  // --- Turkish ---
  /sayfa bulunamadi|aradiginiz sayfa|bir hata olustu|erisim engellendi/,
  /tum cerezleri kabul|cerez tercihleri/,
  // --- Romance / Germanic ---
  /pagina no encontrada|no se encontro|pagina nao encontrada|erro inesperado/,
  /page introuvable|une erreur (est|s'est) produite|acces refuse/,
  /seite nicht gefunden|ein fehler ist aufgetreten|zugriff verweigert/,
  /pagina non trovata|si e verificato un errore/,
  /pagina niet gevonden|er is een fout opgetreden/,
  /alle cookies akzeptieren|accepter tous les cookies|aceptar todas las cookies/,
  // --- Nordic / Slavic ---
  /sidan kunde inte hittas|siden ble ikke funnet|sivua ei loytynyt/,
  /страница не найдена|произошла ошибка|доступ запрещен/,
  /сторінку не знайдено|nie znaleziono strony|wystapil blad/,
  // --- Asian / Middle Eastern ---
  /halaman tidak ditemukan|terjadi kesalahan/,
  /khong tim thay trang|da xay ra loi/,
  /ไม่พบหน้า|เกิดข้อผิดพลาด/,
  /الصفحة غير موجودة|لم نتمكن من العثور/,
  /حدث خطأ|إعادة المحاولة/,
  /إدارة ملفات تعريف الارتباط|قبول جميع/,
  /صفحه یافت نشد|خطایی رخ داد/,
  /הדף לא נמצא|אירעה שגיאה/,
  /पृष्ठ नहीं मिला|कुछ गलत हो गया/,
  /页面(未|不存在|找不到)|找不到(该|該)?(页面|網頁)|出错了|發生錯誤|拒绝访问/,
  /ページが見つかりません|エラーが発生しました|アクセスが拒否/,
  /페이지를 찾을 수 없|오류가 발생|접근이 거부/,
];

