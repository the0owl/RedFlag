import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMockDb } from "@/lib/db/mock";
import {
  lookupRegistryTosUrl,
  recordDiscoveredTosUrl,
  siteNameFromDomain,
} from "./registry";

// The mock store lives on globalThis to survive HMR; reset it so each case
// starts from the curated seed (which already contains google.com et al).
beforeEach(() => {
  (globalThis as unknown as { __itsflagStore?: unknown }).__itsflagStore =
    undefined;
});

describe("siteNameFromDomain", () => {
  it("title-cases the first label, matching the curated seed rows", () => {
    expect(siteNameFromDomain("twitch.tv")).toBe("Twitch");
    expect(siteNameFromDomain("example.co.uk")).toBe("Example");
  });
});

describe("recordDiscoveredTosUrl", () => {
  it("registers an unknown site in the standard row form", async () => {
    await recordDiscoveredTosUrl(
      "https://acme-widgets.com/pricing?ref=x",
      "https://acme-widgets.com/legal/terms",
    );

    const entry = await getMockDb().findSiteEntryByDomain("acme-widgets.com");
    expect(entry).toMatchObject({
      domain: "acme-widgets.com",
      name: "Acme-widgets",
      site_url: "https://acme-widgets.com",
      tos_url: "https://acme-widgets.com/legal/terms",
    });
  });

  it("makes the site resolvable by the discovery lookup afterwards", async () => {
    await recordDiscoveredTosUrl("https://foo.com", "https://foo.com/terms");
    expect(await lookupRegistryTosUrl("foo.com")).toBe("https://foo.com/terms");
  });

  it("keys on the registrable domain, so a subdomain scan registers the site", async () => {
    await recordDiscoveredTosUrl(
      "https://shop.acme.com/cart",
      "https://acme.com/terms",
    );
    expect(await lookupRegistryTosUrl("acme.com")).toBe(
      "https://acme.com/terms",
    );
  });

  it("never overwrites an existing ToS URL — admin and curated rows win", async () => {
    const db = getMockDb();
    const before = await db.findSiteEntryByDomain("google.com");
    expect(before?.tos_url).toBe("https://policies.google.com/terms");

    await recordDiscoveredTosUrl(
      "https://www.google.com",
      "https://www.google.com/terms-guessed",
    );

    const after = await db.findSiteEntryByDomain("google.com");
    expect(after?.tos_url).toBe("https://policies.google.com/terms");
    expect(after?.id).toBe(before?.id);
  });

  it("fills in a registered site that has no ToS URL yet, keeping its name", async () => {
    const db = getMockDb();
    await db.upsertSiteEntry({
      domain: "acme.com",
      name: "ACME Corporation",
      site_url: "https://acme.com",
      tos_url: null,
    });

    await recordDiscoveredTosUrl("https://acme.com", "https://acme.com/tos");

    const entry = await db.findSiteEntryByDomain("acme.com");
    expect(entry?.tos_url).toBe("https://acme.com/tos");
    expect(entry?.name).toBe("ACME Corporation");
  });

  it("refuses to register a ToS hosted on a different registrable domain", async () => {
    // site_registry is shared by every user and this path is driven by whoever
    // scanned. Without the check, scanning a domain you control installs your
    // document as the canonical ToS other people's scans get judged against.
    const db = getMockDb();
    await recordDiscoveredTosUrl(
      "https://attacker-site.com/",
      "https://someone-elses-host.net/fake-terms",
    );
    expect(await db.findSiteEntryByDomain("attacker-site.com")).toBeFalsy();
  });

  it("still allows a ToS on a subdomain of the same site", async () => {
    await recordDiscoveredTosUrl(
      "https://acme-tools.com/",
      "https://legal.acme-tools.com/terms",
    );
    expect(await lookupRegistryTosUrl("acme-tools.com")).toBe(
      "https://legal.acme-tools.com/terms",
    );
  });

  it("is a no-op for unusable input instead of writing a junk row", async () => {
    const db = getMockDb();
    const count = (await db.listSiteEntries()).length;
    await recordDiscoveredTosUrl("not a url", "https://foo.com/terms");
    await recordDiscoveredTosUrl("https://foo.com", "   ");
    expect((await db.listSiteEntries()).length).toBe(count);
  });

  it("swallows database failures so a scan never fails on a registry write", async () => {
    const db = getMockDb();
    const spy = vi
      .spyOn(db, "upsertSiteEntry")
      .mockRejectedValue(new Error("boom"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      recordDiscoveredTosUrl("https://foo.com", "https://foo.com/terms"),
    ).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();

    spy.mockRestore();
    logged.mockRestore();
  });
});
