// extension/lib/signup.js
const AGREE_RE = /(agree|consent).{0,40}(terms|privacy|tos)|terms of service|terms & conditions|أوافق|الشروط|الخصوصية/i;
const SIGNUP_RE = /(sign\s?up|register|create (an )?account|join|get started|إنشاء|تسجيل)/i;

function checkboxText(cb, doc) {
  let text = "";
  if (cb.id) {
    const lbl = doc.querySelector(`label[for="${cb.id}"]`);
    if (lbl) text += " " + lbl.textContent;
  }
  const wrap = cb.closest("label") || cb.parentElement;
  if (wrap) text += " " + wrap.textContent;
  return text;
}

function hasAgreementCheckbox(doc) {
  const boxes = doc.querySelectorAll('input[type="checkbox"]');
  return Array.from(boxes).some((cb) => AGREE_RE.test(checkboxText(cb, doc)));
}

function hasRegistrationForm(doc) {
  const hasPassword = !!doc.querySelector('input[type="password"]');
  if (!hasPassword) return false;
  const hasIdentifier = !!doc.querySelector('input[type="email"], input[type="text"], input[name*="email" i], input[name*="user" i]');
  if (!hasIdentifier) return false;
  const controls = doc.querySelectorAll('button, input[type="submit"], [role="button"]');
  return Array.from(controls).some((el) => SIGNUP_RE.test(el.textContent || el.value || ""));
}

export function detectSignup(doc) {
  return hasAgreementCheckbox(doc) || hasRegistrationForm(doc);
}
