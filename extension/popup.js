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
const SEV_RANK = { low: 0, medium: 1, high: 2 };
// Tally chips read worst-first, as on the site.
const CHIP_ORDER = ["high", "medium", "low"];

// Mirrors dict.categories on the site. Unknown keys (older scans that stored
// free text) fall through to the raw value, same as categoryLabel() does.
const CATEGORY = {
  "data-sharing": "Data sharing",
  tracking: "Tracking & cookies",
  "content-license": "Content license",
  arbitration: "Arbitration & disputes",
  "class-action-waiver": "Class-action waiver",
  billing: "Billing & payments",
  "terms-changes": "Terms changes",
  "data-retention": "Data retention",
  liability: "Liability & warranties",
  other: "Other",
};

// The glance list is a summary, not the report: the top few flags by severity,
// with the rest behind "show more". The list also scrolls internally, so an
// unusually long title can never push the CTA off screen.
const MAX_ROWS = 4;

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
 * 2. At a glance: a severity tally plus one ruled line per red flag, worst
 * first. A table of contents for the full report, not a stack of cards.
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

  const rows = [...findings]
    .sort((a, b) => (SEV_RANK[b.severity] ?? 0) - (SEV_RANK[a.severity] ?? 0))
    .slice(0, MAX_ROWS)
    .map((f) => `
      <li>
        <span class="label">${esc(CATEGORY[f.category] || f.category || "Other")} ·
          <span style="color:hsl(var(--risk-${f.severity}))">${SEV_LABEL[f.severity] || esc(f.severity)}</span>
        </span>
        <p class="glance-title">${esc(f.title)}</p>
      </li>`)
    .join("");

  return `
    <div class="glance-head">
      <span class="label">At a glance</span>
      <span class="tally">${tally}</span>
    </div>
    <div class="glance-scroll"><ul class="glance">${rows}</ul></div>`;
}

/** 3. The way out to the full scan on the website. */
function showMoreHtml(result, hidden) {
  const url = result.scanId ? `${BASE_URL}/scan/${result.scanId}` : BASE_URL;
  const label = hidden > 0
    ? `Show ${hidden} more · read full scan`
    : "Read the full scan";
  return `
    <a class="btn-outline show-more" href="${url}" target="_blank" rel="noopener">
      ${label}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>
    </a>`;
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

  el.innerHTML =
    heroHtml(result, level) +
    glance +
    showMoreHtml(result, Math.max(0, findings.length - MAX_ROWS));
}

async function refresh() {
  const view = await send({ type: "get-view" });
  const { mode, plan, result } = view || {};
  if (!plan) {
    $("plan").innerHTML = `<a href="${BASE_URL}/login" target="_blank">Sign in</a>`;
    $("scan").disabled = true;
    $("result").innerHTML = `<div class="empty">Sign in at itsflag.com to scan.</div>`;
    return;
  }
  $("plan").textContent = plan.isPro ? "Pro" : `Free · ${plan.creditsLeft ?? 0} left`;
  $("mode").checked = mode === "auto";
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
