import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cover for the egress guard. The properties under test are the ones an SSRF
 * payload probes: which literals count as private, that the shape checks run
 * before any socket is opened, that a *name* pointing at a private address is
 * refused as firmly as the literal, and that a redirect gets the same treatment
 * as the original URL.
 */

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup }));

const {
  BlockedUrlError,
  assertPublicUrl,
  checkUrlShape,
  isBlockedIp,
  isBlockedIpv4,
  isBlockedIpv6,
  safeFetch,
} = await import("./net-guard");

/** Resolve every hostname to one public address unless a test says otherwise. */
function resolvesTo(...addresses: string[]) {
  lookup.mockResolvedValue(addresses.map((address) => ({ address, family: 4 })));
}

beforeEach(() => {
  vi.clearAllMocks();
  resolvesTo("93.184.216.34");
});

describe("isBlockedIpv4", () => {
  const blocked = [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1", // CGNAT
    "127.0.0.1",
    "169.254.169.254", // cloud metadata
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
  ];
  it.each(blocked)("blocks %s", (ip) => {
    expect(isBlockedIpv4(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "100.63.255.255"])(
    "allows %s",
    (ip) => {
      expect(isBlockedIpv4(ip)).toBe(false);
    },
  );

  it("fails closed on anything it cannot parse", () => {
    // A guard that returns "not blocked" for garbage is worse than no guard.
    for (const junk of ["", "1.2.3", "1.2.3.4.5", "999.1.1.1", "0x7f.0.0.1"]) {
      expect(isBlockedIpv4(junk)).toBe(true);
    }
  });
});

describe("isBlockedIpv6", () => {
  it.each([
    "::",
    "::1",
    "fc00::1", // unique-local
    "fd12:3456::1",
    "fe80::1", // link-local
    "fe80::1%eth0", // scoped — the zone must not defeat the check
    "2001:db8::1",
    "::ffff:127.0.0.1", // v4-mapped loopback
    "::ffff:169.254.169.254",
    "64:ff9b::10.0.0.1", // NAT64 into RFC1918
  ])("blocks %s", (ip) => {
    expect(isBlockedIpv6(ip)).toBe(true);
  });

  it.each(["2606:4700::1111", "::ffff:8.8.8.8", "[2606:4700::1111]"])(
    "allows %s",
    (ip) => {
      expect(isBlockedIpv6(ip)).toBe(false);
    },
  );

  it("fails closed on malformed literals", () => {
    for (const junk of ["", "1:2:3", "::1::2", "gggg::1", "1:2:3:4:5:6:7:8:9"]) {
      expect(isBlockedIpv6(junk)).toBe(true);
    }
  });
});

describe("isBlockedIp", () => {
  it("refuses anything that is not an IP literal", () => {
    // Callers only reach this with a resolved address; a hostname here is a bug,
    // and guessing would mean guessing in the permissive direction.
    expect(isBlockedIp("example.com")).toBe(true);
  });
});

describe("checkUrlShape", () => {
  it("accepts an ordinary http(s) url", () => {
    expect(checkUrlShape("https://example.com/terms").hostname).toBe("example.com");
    expect(checkUrlShape("http://example.com:80/").port).toBe("");
  });

  it.each([
    ["file:///etc/passwd", "scheme"],
    ["gopher://example.com/", "scheme"],
    ["http://example.com:6379/", "port"],
    ["http://example.com:22/", "port"],
    ["https://user:pw@example.com/", "credentials"],
    ["https://example.com@evil.test/", "credentials"],
    ["not a url", "unparseable"],
  ])("refuses %s", (raw, reason) => {
    expect(() => checkUrlShape(raw)).toThrow(BlockedUrlError);
    expect(() => checkUrlShape(raw)).toThrow(new RegExp(reason));
  });
});

describe("assertPublicUrl", () => {
  it("passes a public literal through without a lookup", async () => {
    await expect(assertPublicUrl("http://8.8.8.8/robots.txt")).resolves.toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("blocks a private literal", async () => {
    await expect(assertPublicUrl("http://169.254.169.254/latest/meta-data/")).rejects.toThrow(
      /blocked address/,
    );
  });

  it("blocks a bracketed IPv6 loopback", async () => {
    await expect(assertPublicUrl("http://[::1]:80/")).rejects.toThrow(/blocked address/);
  });

  it("blocks a hostname that resolves to a private address", async () => {
    // The case a literal-only blocklist misses entirely.
    resolvesTo("127.0.0.1");
    await expect(assertPublicUrl("https://internal.corp/")).rejects.toThrow(
      /resolves to blocked 127\.0\.0\.1/,
    );
  });

  it("blocks a hostname with even one private record among public ones", async () => {
    resolvesTo("93.184.216.34", "10.0.0.5");
    await expect(assertPublicUrl("https://split.test/")).rejects.toThrow(/blocked 10\.0\.0\.5/);
  });

  it("treats a failed or empty lookup as blocked", async () => {
    lookup.mockRejectedValueOnce(new Error("ENOTFOUND"));
    await expect(assertPublicUrl("https://nope.test/")).rejects.toThrow(/dns lookup failed/);
    lookup.mockResolvedValueOnce([]);
    await expect(assertPublicUrl("https://empty.test/")).rejects.toThrow(/no addresses/);
  });
});

describe("safeFetch", () => {
  function redirectTo(location: string, status = 302) {
    return new Response(null, { status, headers: { location } });
  }

  it("returns the response and reports the url it ended on", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("terms", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await safeFetch("https://example.com/terms");
    expect(await res.text()).toBe("terms");
    // A manual fetch leaves `url` empty; callers resolve relative links against it.
    expect(res.url).toBe("https://example.com/terms");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.com/terms",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("follows a public redirect and reports the final url", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(redirectTo("/legal/terms"))
      .mockResolvedValueOnce(new Response("terms", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await safeFetch("https://example.com/terms");
    expect(res.url).toBe("https://example.com/legal/terms");
  });

  it("refuses a redirect onto a private host", async () => {
    // The bypass an input-only check cannot see: first hop public, second not.
    const fetchMock = vi.fn().mockResolvedValueOnce(redirectTo("http://169.254.169.254/"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(safeFetch("https://example.com/terms")).rejects.toThrow(BlockedUrlError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses a redirect that changes scheme or port", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(redirectTo("http://example.com:6379/")));
    await expect(safeFetch("https://example.com/")).rejects.toThrow(/port not allowed/);
  });

  it("gives up rather than looping forever", async () => {
    let n = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => Promise.resolve(redirectTo(`/hop${n++}`))),
    );
    await expect(safeFetch("https://example.com/")).rejects.toThrow(/too many redirects/);
  });

  it("checks the url before opening a socket", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(safeFetch("http://127.0.0.1:8080/")).rejects.toThrow(BlockedUrlError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
