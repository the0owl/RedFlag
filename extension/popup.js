// extension/popup.js
import { BASE_URL } from "./config.js";

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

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

function renderResult(result) {
  const el = $("result");
  if (!result) {
    el.innerHTML = `<div class="empty">No scan yet for this site.</div>`;
    return;
  }
  if (!result.ok) {
    el.innerHTML = String(result.error).includes("noCredits")
      ? `<div class="empty">Out of free scans. <a href="${BASE_URL}/profile" target="_blank">Upgrade</a>.</div>`
      : `<div class="empty">Scan failed. Try again.</div>`;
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

async function refresh() {
  const view = await send({ type: "get-view" });
  const { mode, plan, result, site } = view || {};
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
  $("mode").checked = mode === "auto";
  // No site means a tab with nothing to read — a new tab, a chrome:// page, a
  // local file. Saying "no scan yet" there would imply one is possible.
  $("scan").disabled = !site;
  if (!site) {
    $("result").innerHTML = `<div class="empty">This page can't be scanned.</div>`;
    return;
  }
  renderResult(result);
}

$("mode").addEventListener("change", (e) =>
  send({ type: "set-mode", mode: e.target.checked ? "auto" : "manual" }));

$("scan").addEventListener("click", async () => {
  $("scan").disabled = true;
  $("scan").textContent = "Scanning…";
  await send({ type: "scan-now" });
  $("scan").textContent = "Scan this site";
  $("scan").disabled = false;
  refresh();
});

refresh();
