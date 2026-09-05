// extension/lib/signup.js
const AGREE_RE = /(agree|consent).{0,40}(terms|privacy|tos)|terms of service|terms & conditions|أوافق|الشروط|الخصوصية/i;
const SIGNUP_RE = /(sign\s?up|register|create (an )?account|join|get started|إنشاء|تسجيل)/i;

/**
 * The wording attached to a checkbox.
 *
 * Labels come from the DOM's own association, not a selector built out of the
 * element's id: ids on a page we do not control are arbitrary strings, and one
 * containing a quote or bracket made `label[for="…"]` a syntax error, which
 * threw out of the detector and left the observer running blind.
 */
function checkboxText(cb) {
  const labels = Array.from(cb.labels ?? []).map((l) => l.textContent);
  // Plenty of forms put the sentence next to the box without labelling it.
  if (!labels.length && cb.parentElement) labels.push(cb.parentElement.textContent);
  return labels.join(" ");
}

function hasAgreementCheckbox(doc) {
  const boxes = doc.querySelectorAll('input[type="checkbox"]');
  return Array.from(boxes).some((cb) => AGREE_RE.test(checkboxText(cb)));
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
