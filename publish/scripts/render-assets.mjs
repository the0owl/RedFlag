// publish/scripts/render-assets.mjs
/**
 * Render the store graphics from publish/assets/src/*.html with headless Chrome.
 *
 * The screenshots contain the real popup (real popup.html + popup.js in an
 * iframe), so they cannot go stale against the product: change the popup, run
 * this again, and the listing artwork follows.
 *
 * Served over http rather than file:// because ES modules need an origin, and
 * each page holds the screenshot open with an <img src="/__delay?ms=…"> — the
 * popup renders asynchronously, and Chrome's --screenshot fires on load.
 *
 *   node publish/scripts/render-assets.mjs            # everything
 *   node publish/scripts/render-assets.mjs marquee    # just the ones that match
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const SRC = "publish/assets/src";
const OUT = join(ROOT, "publish", "assets");
const PORT = 8899;

// Chrome Web Store, "Store listing" tab: screenshots 1280x800, small promo tile
// 440x280, marquee 1400x560. The 128x128 store icon is the extension's own.
const TARGETS = [
  { src: "screenshot-1-report.html", out: "screenshot-1-report.png", w: 1280, h: 800 },
  { src: "screenshot-2-signup.html", out: "screenshot-2-signup.png", w: 1280, h: 800 },
  { src: "screenshot-3-no-terms.html", out: "screenshot-3-no-terms.png", w: 1280, h: 800 },
  { src: "screenshot-4-progress.html", out: "screenshot-4-progress.png", w: 1280, h: 800 },
  { src: "screenshot-5-account.html", out: "screenshot-5-account.png", w: 1280, h: 800 },
  { src: "promo-small.html", out: "promo-small-440x280.png", w: 440, h: 280 },
  { src: "promo-marquee.html", out: "promo-marquee-1400x560.png", w: 1400, h: 560 },
];

const CHROME = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error("No Chrome found. Set CHROME=/path/to/chrome");

const MIME = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml",
};
// 1x1 transparent PNG, the body of the delay response.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=",
  "base64",
);

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  // Holds the page's load event open, which is what holds the screenshot.
  if (url.pathname === "/__delay") {
    const ms = Math.min(Number(url.searchParams.get("ms")) || 500, 10_000);
    setTimeout(() => res.writeHead(200, { "content-type": "image/png" }).end(PIXEL), ms);
    return;
  }
  const file = join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});

/** Width, height and colour type, read straight out of the PNG header. */
function pngInfo(path) {
  const b = readFileSync(path);
  const COLOR = { 0: "grey", 2: "rgb", 4: "grey+a", 6: "rgba" };
  return {
    w: b.readUInt32BE(16),
    h: b.readUInt32BE(20),
    depth: b[24],
    color: COLOR[b[25]] ?? b[25],
    kb: (b.length / 1024).toFixed(0),
  };
}

function shoot({ src, out, w, h }) {
  const profile = mkdtempSync(join(tmpdir(), "itsflag-shot-"));
  const args = [
    "--headless=new", "--disable-gpu", "--hide-scrollbars",
    "--force-device-scale-factor=1", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-sync", `--user-data-dir=${profile}`,
    `--window-size=${w},${h}`, `--screenshot=${join(OUT, out)}`,
    `http://127.0.0.1:${PORT}/${SRC}/${src}`,
  ];
  return new Promise((done, fail) => {
    const child = spawn(CHROME, args, { stdio: "ignore" });
    child.on("error", fail);
    child.on("exit", (code) => {
      rmSync(profile, { recursive: true, force: true });
      code === 0 ? done() : fail(new Error(`${src}: chrome exited ${code}`));
    });
  });
}

const only = process.argv.slice(2);
const wanted = TARGETS.filter((t) => !only.length || only.some((a) => t.src.includes(a)));

mkdirSync(OUT, { recursive: true });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
try {
  for (const t of wanted) {
    await shoot(t);
    const got = pngInfo(join(OUT, t.out));
    const ok = got.w === t.w && got.h === t.h;
    console.log(
      `${ok ? "ok  " : "BAD "} ${t.out.padEnd(30)} ${got.w}x${got.h} ${got.color} ${got.kb} KB` +
        (ok ? "" : `  — wanted ${t.w}x${t.h}`),
    );
  }
} finally {
  server.close();
}
