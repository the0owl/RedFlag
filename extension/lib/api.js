// extension/lib/api.js
// AUTH MODE (from Task 3 spike): "cookie". If "bearer", authInit also attaches
// an Authorization header read from chrome.cookies — see Task 3 Step 6.
import { apiUrl } from "../config.js";

export function parseNdjson(text) {
  const out = [];
  const parts = text.split("\n");
  // Last element is a partial line unless text ended with \n (then it is "").
  for (let i = 0; i < parts.length - 1; i++) {
    const line = parts[i].trim();
    if (line) out.push(JSON.parse(line));
  }
  return out;
}

function authInit() {
  return { credentials: "include" }; // bearer mode: add { headers: { Authorization: ... } }
}

export async function fetchMe() {
  const res = await fetch(apiUrl("/api/me"), { ...authInit() });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`me ${res.status}`);
  // Take the plan and nothing else. /api/me also returns the account email,
  // which nothing in the extension reads — dropping it at the boundary keeps it
  // out of the worker's memory entirely, so the extension handles no personal
  // information and the store listing can say so.
  const { isPro, unlimited, creditsLeft } = await res.json();
  return { isPro, unlimited, creditsLeft };
}

export async function scan({ url, language = "en" }, onFallback = () => {}) {
  const res = await fetch(apiUrl("/api/analyze"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, language }),
    ...authInit(),
  });
  if (res.status === 401) throw new Error("unauthenticated");
  if (!res.ok) throw new Error(`analyze ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let seen = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = parseNdjson(buf);
    for (const line of lines.slice(seen)) {
      if (line.type === "fallback") onFallback();
      else if (line.type === "error") throw new Error(line.error || "scanFailed");
      else if (line.type === "result") return line;
    }
    seen = lines.length;
  }
  throw new Error("scanFailed");
}
