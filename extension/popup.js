// extension/popup.js
import { BASE_URL } from "./config.js";

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

function renderResult(result) {
  const el = $("result");
  if (!result) { el.textContent = "No scan yet for this site."; return; }
  if (!result.ok) {
    if (String(result.error).includes("noCredits")) {
      el.innerHTML = `Out of free scans. <a href="${BASE_URL}/profile" target="_blank">Upgrade</a>.`;
    } else {
      el.textContent = `Scan failed. Try again.`;
    }
    return;
  }
  const findings = (result.findings || []).slice(0, 5).map((f) =>
    `<div class="finding sev-${f.severity}"><strong>${f.title}</strong><br>${f.description}</div>`
  ).join("");
  el.innerHTML = `<div class="score">${result.score}/100</div><p>${result.summary || ""}</p>${findings}`;
}

async function refresh() {
  const view = await send({ type: "get-view" });
  const { mode, plan, result } = view || {};
  if (!plan) {
    $("plan").innerHTML = `<a href="${BASE_URL}/login" target="_blank">Sign in</a>`;
    $("scan").disabled = true;
    $("result").textContent = "Sign in at itsflag.com to scan.";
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
