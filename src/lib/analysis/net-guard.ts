import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Egress guard for the discovery ladder.
 *
 * Rungs 3 and 4 fetch a user-supplied origin from *this server's own socket*
 * (every other outbound read goes through the Jina reader, which sits outside
 * our network). Without a guard that is a server-side request forgery primitive:
 * a scan of `http://10.0.0.5:6379/` or `http://169.254.169.254/` makes the app
 * probe its own private network on the caller's behalf.
 *
 * Three checks, because any one alone is bypassable:
 *   1. shape   — scheme must be http(s), port must be a web port, no userinfo;
 *   2. address — the hostname's *resolved* addresses must all be public, which
 *      is what stops `internal.corp` and DNS names pointed at 127.0.0.1;
 *   3. per-hop — redirects are followed manually so a public host cannot 302 us
 *      onto a private one.
 *
 * Residual risk, documented rather than hidden: a DNS record that changes
 * between our lookup and the connect (rebinding) still slips through, since we
 * re-resolve rather than pinning the checked address. Closing that needs a
 * dispatcher-level connect hook; the checks here remove the practical attack.
 */

/** How many redirects to follow before giving up. */
const MAX_REDIRECTS = 5;

/** Ports a public web document is plausibly served on. Blocks port scanning. */
const ALLOWED_PORTS = new Set(["", "80", "443"]);

/** Thrown when a URL is refused before any connection is made. */
export class BlockedUrlError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "BlockedUrlError";
  }
}

/** IPv4 CIDRs that must never be reachable: [network, prefix length]. */
const BLOCKED_V4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // RFC1918
  ["100.64.0.0", 10], // RFC6598 CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local — cloud metadata lives here
  ["172.16.0.0", 12], // RFC1918
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.168.0.0", 16], // RFC1918
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, incl. 255.255.255.255
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    n = n * 2 ** 8 + value;
  }
  return n;
}

/** True when an IPv4 literal falls in a range we refuse to connect to. */
export function isBlockedIpv4(ip: string): boolean {
  const addr = ipv4ToInt(ip);
  if (addr === null) return true; // unparseable — fail closed
  return BLOCKED_V4.some(([network, prefix]) => {
    const base = ipv4ToInt(network);
    if (base === null) return false;
    // prefix 0 would shift by 32, which is a no-op in JS; no entry uses it.
    const mask = prefix === 0 ? 0 : (-1 << (32 - prefix)) >>> 0;
    return (addr & mask) >>> 0 === (base & mask) >>> 0;
  });
}

/** Expand any IPv6 form (including `::`) into its 16 bytes, or null. */
function ipv6Bytes(ip: string): Uint8Array | null {
  let text = ip.replace(/^\[|\]$/g, "");
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone); // scoped addresses are link-local

  // A trailing dotted quad (::ffff:127.0.0.1) becomes two hex groups.
  const dotted = text.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const v4 = ipv4ToInt(dotted[1]);
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    text = `${text.slice(0, dotted.index)}${hi}:${lo}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = 8 - head.length - tail.length;
  if (fill < 0 || (halves.length === 1 && fill !== 0)) return null;

  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...tail];
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    const group = groups[i];
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    const value = parseInt(group, 16);
    bytes[i * 2] = (value >> 8) & 0xff;
    bytes[i * 2 + 1] = value & 0xff;
  }
  return bytes;
}

/** True when an IPv6 literal is loopback, link-local, ULA, or v4-mapped-private. */
export function isBlockedIpv6(ip: string): boolean {
  const b = ipv6Bytes(ip);
  if (b === null) return true; // unparseable — fail closed

  const allZero = b.every((byte) => byte === 0);
  if (allZero) return true; // ::
  if (b.slice(0, 15).every((byte) => byte === 0) && b[15] === 1) return true; // ::1
  if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique-local
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true; // 2001:db8::/32

  // v4-mapped (::ffff:0:0/96) and NAT64 (64:ff9b::/96) tunnel an IPv4 target
  // through an IPv6 literal, so re-check the embedded address.
  const mapped =
    b.slice(0, 10).every((byte) => byte === 0) && b[10] === 0xff && b[11] === 0xff;
  const nat64 =
    b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b &&
    b.slice(4, 12).every((byte) => byte === 0);
  if (mapped || nat64) {
    return isBlockedIpv4(`${b[12]}.${b[13]}.${b[14]}.${b[15]}`);
  }
  return false;
}

/** True when an IP literal of either family must not be connected to. */
export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip.replace(/^\[|\]$/g, ""));
  if (family === 4) return isBlockedIpv4(ip);
  if (family === 6) return isBlockedIpv6(ip);
  return true; // not an IP at all — caller should not have asked
}

/**
 * Check everything about a URL that needs no network: scheme, port, userinfo.
 * Returns the parsed URL so callers don't parse twice. Throws BlockedUrlError.
 */
export function checkUrlShape(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError("unparseable url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedUrlError(`scheme not allowed: ${url.protocol}`);
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new BlockedUrlError(`port not allowed: ${url.port}`);
  }
  // Credentials in a fetch target are never something we want to forward, and
  // `https://trusted.com@evil.com/` reads as trusted to a human.
  if (url.username || url.password) {
    throw new BlockedUrlError("credentials in url");
  }
  return url;
}

/**
 * Full pre-flight check: shape, then every address the hostname resolves to.
 * A hostname is refused if *any* of its addresses is private, so a name with
 * both a public and a loopback record cannot be used to smuggle a connection.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const url = checkUrlShape(raw);
  const host = url.hostname.replace(/^\[|\]$/g, "");

  if (isIP(host)) {
    if (isBlockedIp(host)) throw new BlockedUrlError(`blocked address: ${host}`);
    return url;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new BlockedUrlError(`dns lookup failed: ${host}`);
  }
  if (addresses.length === 0) throw new BlockedUrlError(`no addresses: ${host}`);
  for (const { address } of addresses) {
    if (isBlockedIp(address)) {
      throw new BlockedUrlError(`${host} resolves to blocked ${address}`);
    }
  }
  return url;
}

/**
 * `fetch` that refuses private destinations, re-checking after every redirect.
 *
 * Redirects are followed by hand (`redirect: "manual"`) because the built-in
 * follower would happily land on a private host after a public first hop — the
 * classic way past an input-only allowlist. The returned Response is the final
 * hop's, with `res.url` set to the URL we actually ended on, matching what
 * `redirect: "follow"` would have given callers.
 */
export async function safeFetch(
  raw: string,
  init: RequestInit = {},
): Promise<Response> {
  let target = (await assertPublicUrl(raw)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(target, { ...init, redirect: "manual" });

    const location = res.status >= 300 && res.status < 400
      ? res.headers.get("location")
      : null;
    if (!location) {
      // Non-redirect: hand back a Response whose `url` reflects the last hop,
      // since a manual fetch leaves that empty and callers rely on it.
      return Object.defineProperty(res, "url", {
        value: target,
        configurable: true,
      });
    }

    res.body?.cancel().catch(() => {});
    const next = new URL(location, target).toString();
    target = (await assertPublicUrl(next)).toString();
  }

  throw new BlockedUrlError(`too many redirects: ${raw}`);
}

