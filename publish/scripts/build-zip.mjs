// publish/scripts/build-zip.mjs
/**
 * Package extension/ for the Chrome Web Store.
 *
 * Two things the uploaded copy must not carry: the test files — a review reads
 * every file it is sent — and the `http://localhost:3000/*` host permission,
 * which cannot be justified in a public listing and can only draw questions.
 * Both are dropped here rather than in the source, so `Load unpacked` on
 * extension/ stays the dev build.
 *
 * No dependencies: the archive is written by hand (deflate + central directory)
 * with a fixed timestamp, so the same source produces the same bytes.
 *
 *   node publish/scripts/build-zip.mjs
 */
import { deflateRawSync } from "node:zlib";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const SRC = join(ROOT, "extension");
const OUT_DIR = join(ROOT, "publish", "build");

/** Anything nobody running the extension ever loads. */
const SKIP = [/\.test\.js$/, /^tests(\/|$)/, /^_/, /^vitest\.config\./, /^README\.md$/, /^\./];
const DEV_HOSTS = [/localhost/, /127\.0\.0\.1/];

// 2026-01-01 00:00, in DOS date/time. Fixed, so two builds of one source match.
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function walk(dir, base = "") {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const rel = posix.join(base, name);
    if (SKIP.some((re) => re.test(rel) || re.test(name))) continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...walk(abs, rel));
    else out.push({ rel, abs });
  }
  return out;
}

/** The manifest is the one file that differs between the dev tree and the upload. */
function contentsOf({ rel, abs }) {
  if (rel !== "manifest.json") return readFileSync(abs);
  const m = JSON.parse(readFileSync(abs, "utf8"));
  m.host_permissions = m.host_permissions.filter((h) => !DEV_HOSTS.some((re) => re.test(h)));
  return Buffer.from(`${JSON.stringify(m, null, 2)}\n`);
}

const files = walk(SRC).map((f) => ({ ...f, data: contentsOf(f) }));
const version = JSON.parse(readFileSync(join(SRC, "manifest.json"), "utf8")).version;

const parts = [];
const central = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(f.rel, "utf8");
  const body = deflateRawSync(f.data, { level: 9 });
  const crc = crc32(f.data);

  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0); // local file header
  local.writeUInt16LE(20, 4); // version needed to extract
  local.writeUInt16LE(0, 6); // flags
  local.writeUInt16LE(8, 8); // deflate
  local.writeUInt16LE(DOS_TIME, 10);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(f.data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28); // extra field length
  name.copy(local, 30);
  parts.push(local, body);

  const entry = Buffer.alloc(46 + name.length);
  entry.writeUInt32LE(0x02014b50, 0); // central directory header
  entry.writeUInt16LE(20, 4); // version made by
  entry.writeUInt16LE(20, 6); // version needed
  entry.writeUInt16LE(0, 8);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt16LE(DOS_TIME, 12);
  entry.writeUInt16LE(DOS_DATE, 14);
  entry.writeUInt32LE(crc, 16);
  entry.writeUInt32LE(body.length, 20);
  entry.writeUInt32LE(f.data.length, 24);
  entry.writeUInt16LE(name.length, 28);
  entry.writeUInt16LE(0, 30); // extra
  entry.writeUInt16LE(0, 32); // comment
  entry.writeUInt16LE(0, 34); // disk number
  entry.writeUInt16LE(0, 36); // internal attributes
  entry.writeUInt32LE(0, 38); // external attributes
  entry.writeUInt32LE(offset, 42);
  name.copy(entry, 46);
  central.push(entry);

  offset += local.length + body.length;
}

const dir = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); // end of central directory
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(dir.length, 12);
end.writeUInt32LE(offset, 16);

const zip = Buffer.concat([...parts, dir, end]);
const out = join(OUT_DIR, `itsflag-ai-${version}.zip`);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(out, zip);

for (const f of files) console.log(`  ${f.rel.padEnd(24)} ${String(f.data.length).padStart(7)} B`);
console.log(`\n${files.length} files, ${(zip.length / 1024).toFixed(1)} KB → ${out}`);
