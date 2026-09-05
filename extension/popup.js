// extension/popup.js
import { BASE_URL } from "./config.js";
import { getMode, setMode } from "./lib/state.js";
import { stepFor, elapsed, touchesScan, FALLBACK_NOTICE } from "./lib/progress.js";
import { failureFor } from "./lib/errors.js";

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);
const storage = chrome.storage.local;

const RISK = {
  low: { label: "Low risk", verdict: "Reasonable terms with minor caveats." },
  medium: { label: "Medium risk", verdict: "Several clauses deserve a closer look." },
  high: { label: "High risk", verdict: "Serious red flags detected. Proceed with caution." },
};
const SEV_LABEL = { low: "Low", medium: "Medium", high: "High" };
// Tally chips read worst-first, as on the site.
const CHIP_ORDER = ["high", "medium", "low"];

function riskLevel(score) {
  if (score >= 67) return "high";
  if (score >= 34) return "medium";
  return "low";
}

function prettyDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

function formatDate(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/**
 * Toxicity gauge, a plain-SVG port of the site's ScoreDial: radial ticks over a
 * 270° arc, the filled run coloured by risk level, a hairline arc underneath.
 */
function dialSvg(score) {
  const TICKS = 44, START = 135, SWEEP = 270, size = 104;
  const cx = size / 2, cy = size / 2;
  const outer = size / 2 - 3;
  const inner = outer - size * 0.085;
  const arcR = inner - size * 0.042;
  const color = `hsl(var(--risk-${riskLevel(score)}))`;
  const filled = Math.round((Math.max(0, Math.min(100, score)) / 100) * TICKS);
  const pt = (r, deg) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  };
  const [ax, ay] = pt(arcR, START);
  const [bx, by] = pt(arcR, START + SWEEP);
  let ticks = "";
  for (let i = 0; i < TICKS; i++) {
    const deg = START + (i / (TICKS - 1)) * SWEEP;
    const [x1, y1] = pt(inner, deg);
    const [x2, y2] = pt(outer, deg);
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${size * 0.019}" stroke-linecap="round" stroke="${i < filled ? color : "hsl(var(--border))"}" />`;
  }
  return `<svg width="${size}" height="${size}" role="img" aria-label="${score} of 100">
    <path d="M ${ax} ${ay} A ${arcR} ${arcR} 0 1 1 ${bx} ${by}" fill="none" stroke="hsl(var(--border))" stroke-width="1" />
    ${ticks}
  </svg>`;
}

/** 1. The score hero, with the scanned document and read date beneath it. */
function heroHtml(result, level) {
  const color = `hsl(var(--risk-${level}))`;
  const src = result.scannedUrl || result.url || "";
  const date = formatDate(result.ts);
  return `
    <section class="hero" style="border-inline-start-color:${color}">
      <div class="hero-main">
        <div class="dial">
          ${dialSvg(result.score)}
          <div class="dial-num">
            <span class="dial-score" style="color:${color}">${result.score}</span>
            <span class="dial-max">/ 100</span>
          </div>
        </div>
        <div class="hero-body">
          <p class="label">Toxicity score</p>
          <h1 class="hero-risk" style="color:${color}">${RISK[level].label}</h1>
          <p class="hero-verdict">${RISK[level].verdict}</p>
          <p class="hero-domain">${esc(prettyDomain(src))}</p>
        </div>
      </div>
      <div class="hero-foot">
        <span class="hero-src">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
          <a href="${esc(src)}" target="_blank" rel="noopener">${esc(src)}</a>
        </span>
        ${date ? `<span class="hero-date">Analyzed on ${esc(date)}</span>` : ""}
      </div>
    </section>`;
}

/**
 * 2. At a glance: the severity tally on its own. The per-flag titles that used
 * to sit here wrapped badly at popup width and read as noise; the full list
 * belongs in the report on the website.
 */
function glanceHtml(findings) {
  const counts = { low: 0, medium: 0, high: 0 };
  for (const f of findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;

  const tally = CHIP_ORDER.filter((s) => counts[s] > 0)
    .map((s) => {
      const c = `var(--risk-${s})`;
      return `<span class="pill" style="border-color:hsl(${c}/0.28);background:hsl(${c}/0.10);color:hsl(${c})">
        <span class="pill-n">${counts[s]}</span><span>${SEV_LABEL[s]}</span>
      </span>`;
    })
    .join("");

  return `
    <div class="glance-head">
      <span class="label">At a glance</span>
      <span class="tally">${tally}</span>
    </div>`;
}

/** 3. The way out to the full scan on the website. */
function showMoreHtml(result) {
  const url = result.scanId ? `${BASE_URL}/scan/${result.scanId}` : BASE_URL;
  return `
    <a class="btn-outline show-more" href="${url}" target="_blank" rel="noopener">
      Show the full scan
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>
    </a>`;
}

/**
 * Signed-out view: a condensed version of the landing page pitch, so someone
 * who just installed the extension knows what it does before being asked to
 * sign in. Same claims as the site, three lines instead of five sections.
 */
function introHtml() {
  const steps = [
    "Finds the Terms of Service of the site you're on, and reads every clause.",
    "Scores it 0 to 100, with each red flag quoted from the source text.",
    "Warns you before you agree, on the pages that ask you to sign up.",
  ];
  return `
    <section class="intro">
      <p class="label">Terms of service analysis</p>
      <h1 class="intro-title">Nobody reads the terms. We do.</h1>
      <ol class="steps">
        ${steps.map((s, i) => `
          <li>
            <span class="steps-n">${String(i + 1).padStart(2, "0")}</span>
            <p class="steps-text">${s}</p>
          </li>`).join("")}
      </ol>
    </section>
    <a class="btn-primary btn-link" href="${BASE_URL}/login" target="_blank" rel="noopener">
      Create a free account
    </a>
    <a class="btn-outline sign-in" href="${BASE_URL}/login" target="_blank" rel="noopener">
      I already have an account
    </a>
    <p class="note">
      Free to start, no card required. The extension uses your itsflag.com
      session — sign in there, then reopen this popup.
    </p>`;
}

/** Signed in, but the site is unreachable: say so instead of guessing. */
function offlineHtml() {
  return `
    <div class="empty">
      Can't reach itsflag.com. Check your connection, then
      <button type="button" id="retry" class="link">try again</button>.
    </div>`;
}

/**
 * A scan in progress — the one for the site in this tab, and only that one.
 *
 * Two tabs can be scanning at once, so the popup is never told about a scan
 * anywhere else: the service worker keeps one entry per site and answers with
 * the entry for the tab in front of the user. The entry lives in storage, so
 * closing and reopening the popup mid-scan finds the scan still running rather
 * than an empty report.
 *
 * The shell is mounted once and then only its moving parts are written, so the
 * step line animates when the step actually changes and not on every tick.
 */
function loadingHtml(entry) {
  return `
    <section class="loading">
      <div class="loading-head">
        <span class="spinner" aria-hidden="true"></span>
        <span class="label">Scanning terms</span>
        <span class="loading-count" id="load-count"></span>
      </div>
      <p class="loading-domain">${esc(prettyDomain(entry.site))}</p>
      <p class="loading-step" id="load-step" role="status"></p>
      <div class="loading-rule" aria-hidden="true"><span class="loading-fill" id="load-fill"></span></div>
      <p class="loading-time"><span id="load-time">0:00</span> elapsed</p>
      <div id="load-notice"></div>
    </section>`;
}

// The scan being shown, and the timer that walks it through the steps. The
// worker keeps no timer of its own: the step is derived from how long the scan
// has been running, so it is right even for a popup opened halfway through.
let shown = null;
let ticker = null;

function paintLoading() {
  const step = $("load-step");
  if (!shown || !step) return;
  const { steps, index, total, fallback } = stepFor(shown);
  if (step.textContent !== steps[index]) {
    step.textContent = steps[index];
    step.classList.remove("fade"); // restart it; only a change is worth animating
    void step.offsetWidth;
    step.classList.add("fade");
  }
  $("load-count").textContent = `${index + 1} / ${total}`;
  $("load-fill").style.width = `${((index + 1) / total) * 100}%`;
  $("load-fill").classList.toggle("is-fallback", fallback);
  $("load-time").textContent = elapsed(Date.now() - shown.startedAt);
  const notice = $("load-notice");
  const want = fallback ? `<p class="loading-notice">${FALLBACK_NOTICE}</p>` : "";
  if (notice.innerHTML !== want) notice.innerHTML = want;
}

function showLoading(entry) {
  // Remounted only for a different site, so a storage write mid-scan — the
  // switch to the backup model — does not restart the animation.
  if (shown?.site !== entry.site) $("result").innerHTML = loadingHtml(entry);
  shown = entry;
  ticker ??= setInterval(paintLoading, 400);
  paintLoading();
}

function stopLoading() {
  clearInterval(ticker);
  ticker = null;
  shown = null;
}

/**
 * A scan that produced no report, and why.
 *
 * Every failure but two used to arrive as "Scan failed. Try again.", so a site
 * with no Terms page — which the API reports precisely, and which no retry can
 * change — looked like the extension was broken. Named, with the site it is
 * about and the one thing that would actually help.
 */
function failureHtml(result) {
  const f = failureFor(result.error);
  const link = f.link
    ? `<a class="btn-outline fail-cta" href="${BASE_URL}${f.link.path}" target="_blank" rel="noopener">
        ${esc(f.link.label)}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>
      </a>`
    : "";
  const site = prettyDomain(result.url);
  return `
    <section class="fail">
      <p class="label">Scan result</p>
      <h1 class="fail-title">${esc(f.title)}</h1>
      <p class="fail-detail">${esc(f.detail)}</p>
      ${site ? `<p class="fail-domain">${esc(site)}</p>` : ""}
    </section>
    ${link}`;
}

function renderResult(result) {
  const el = $("result");
  if (!result) {
    el.innerHTML = `<div class="empty">No scan yet for this site.</div>`;
    return;
  }
  if (!result.ok) {
    el.innerHTML = failureHtml(result);
    return;
  }

  const level = riskLevel(result.score);
  const findings = result.findings || [];
  const glance = findings.length
    ? glanceHtml(findings)
    : `<div class="glance-head"><span class="label">At a glance</span></div>
       <div class="empty">No red flags found.</div>`;

  el.innerHTML = heroHtml(result, level) + glance + showMoreHtml(result);
}

/** What auto scan will actually do, which depends on the plan. */
function modeHint(auto, isPro) {
  if (!auto) return "";
  return isPro
    ? "Every new site is scanned as you open it."
    : "You'll be asked first. Each scan uses one credit.";
}

// Remembered so the hint can be re-rendered on a toggle, when no reply is in hand.
let planIsPro = false;
function setModeHint(pro = planIsPro) {
  planIsPro = pro;
  const hint = modeHint($("mode").checked, pro);
  $("mode-hint").textContent = hint;
  $("mode-hint").hidden = !hint;
}

/** Disabled and saying why, so the button never invites a second scan. */
function setScanBusy(busy) {
  $("scan").textContent = busy ? "Scanning…" : "Scan this site";
  $("scan").disabled = busy;
}

async function refresh() {
  // A worker that dies mid-message answers nothing; treat that as unreachable
  // rather than leaving the popup blank forever.
  const view = await send({ type: "get-view" }).catch(() => null);
  const { plan, result, site, offline, scanning } = view || { offline: true };
  // A scan is only worth showing when there is a plan behind it and a site to
  // show it for. Anything else on screen has to stop the timer, or it keeps
  // writing into a report that has replaced it.
  const busy = !!(scanning && !offline && plan && site);
  if (!busy) stopLoading();
  if (offline) {
    $("plan").textContent = "";
    $("controls").hidden = false;
    // Auto scan is stored locally, so it stays usable; scanning is not.
    setScanBusy(false);
    $("scan").disabled = true;
    $("result").innerHTML = offlineHtml();
    $("retry").addEventListener("click", refresh);
    return;
  }
  if (!plan) {
    // Nothing to scan with yet, so the pitch replaces both the report and the
    // scan controls rather than sitting above a dead button.
    $("plan").textContent = "";
    $("controls").hidden = true;
    $("result").innerHTML = introHtml();
    return;
  }
  $("controls").hidden = false;
  $("plan").textContent = plan.isPro ? "Pro" : `Free · ${plan.creditsLeft ?? 0} left`;
  // The toggle itself is never written here. It is set once at startup from
  // storage, and after that the user is the only one who moves it — a refresh
  // arriving late used to overwrite the switch they had just flipped.
  setModeHint(plan.isPro);
  setScanBusy(busy);
  // No site means a tab with nothing to read — a new tab, a chrome:// page, a
  // local file. Saying "no scan yet" there would imply one is possible.
  if (!site) {
    $("scan").disabled = true;
    $("result").innerHTML = `<div class="empty">This page can't be scanned.</div>`;
    return;
  }
  if (busy) return showLoading(scanning);
  renderResult(result);
}

// The scan and its progress belong to the service worker, so the popup follows
// storage instead of polling: a scan starting, switching to the backup model or
// finishing all land here, whether this popup asked for it or auto scan did.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (touchesScan(changes) || "currentView" in changes)) refresh();
});

$("mode").addEventListener("change", async (e) => {
  const auto = e.target.checked;
  setModeHint();
  // Written straight to storage rather than asked of the service worker: the
  // worker may be asleep, and a message that loses the race with the popup
  // closing would drop the setting silently. The background reads the mode from
  // storage on every tab event, so there is nothing to notify.
  await setMode(storage, auto ? "auto" : "manual");
  // Best effort: apply it to the tab in front of the user, not just the next
  // one they open. If the popup closes first, the next navigation handles it.
  if (auto) send({ type: "evaluate-now" }).catch(() => {});
});

$("scan").addEventListener("click", () => {
  setScanBusy(true);
  // Deliberately not awaited before rendering: the reply only lands when the
  // whole scan is over, and until then the loading screen is driven by the
  // progress in storage. The reply is still the backstop for a scan that never
  // started — an unscannable tab, or one already running for this site.
  send({ type: "scan-now" }).then(refresh, refresh);
});

// The switch comes from local storage, so it is right before the first reply
// from the service worker arrives — and stays right if none ever does.
(async () => {
  $("mode").checked = (await getMode(storage)) === "auto";
  setModeHint();
})();
refresh();
