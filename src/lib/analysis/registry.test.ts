import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMockDb } from "@/lib/db/mock";
import {
  lookupRegistryTosUrl,
  recordDiscoveredTosUrl,
  repairTosUrl,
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

/**
 * `repairTosUrl` is the only path allowed to overwrite a non-empty `tos_url`, so
 * every test here is about the fence around that permission: the old URL must be
 * the one that just failed, and the new one must belong to the same site.
 */
describe("repairTosUrl", () => {
  const GOOGLE_ROW_URL = "https://policies.google.com/terms";

  it("replaces the URL that just failed content validation", async () => {
    const db = getMockDb();
    await db.upsertSiteEntry({
      domain: "adobe.com",
      name: "Adobe",
      site_url: "https://www.adobe.com",
      tos_url: "https://www.adobe.com/terms",
    });

    await repairTosUrl(
      "https://www.adobe.com",
      "https://www.adobe.com/terms",
      "https://www.adobe.com/legal/terms.html",
    );

    expect(await lookupRegistryTosUrl("adobe.com")).toBe(
      "https://www.adobe.com/legal/terms.html",
    );
  });

  it("keeps the row's identity and admin-chosen name", async () => {
    const db = getMockDb();
    const before = await db.upsertSiteEntry({
      domain: "acme.com",
      name: "ACME Corporation",
      site_url: "https://acme.com",
      tos_url: "https://acme.com/terms",
    });

    await repairTosUrl(
      "https://acme.com",
      "https://acme.com/terms",
      "https://acme.com/legal/terms",
    );

    const after = await db.findSiteEntryByDomain("acme.com");
    expect(after?.id).toBe(before.id);
    expect(after?.name).toBe("ACME Corporation");
    expect(after?.site_url).toBe("https://acme.com");
  });

  it("leaves the row alone when it no longer holds the failed URL", async () => {
    // Compare-and-swap, not a blind write: between the scan reading the row and
    // this call, an admin may have corrected it — as actually happened to the
    // adobe.com row mid-investigation. Overwriting then would undo their fix
    // with a URL discovered against the *old* value.
    const db = getMockDb();

    await repairTosUrl(
      "https://www.google.com",
      "https://www.google.com/terms-stale",
      "https://www.google.com/terms-discovered",
    );

    const after = await db.findSiteEntryByDomain("google.com");
    expect(after?.tos_url).toBe(GOOGLE_ROW_URL);
  });

  it("does not create a row for a domain the registry has never seen", async () => {
    // Nothing failed here — the broken URL came from the in-repo file or the
    // ladder. Registering the site is recordDiscoveredTosUrl's job, under its
    // own rules.
    const db = getMockDb();
    const count = (await db.listSiteEntries()).length;

    await repairTosUrl(
      "https://never-registered.example",
      "https://never-registered.example/terms",
      "https://never-registered.example/legal/terms",
    );

    expect((await db.listSiteEntries()).length).toBe(count);
    expect(
      await db.findSiteEntryByDomain("never-registered.example"),
    ).toBeFalsy();
  });

  it("refuses a replacement hosted on a different registrable domain", async () => {
    // The same-domain fence from recordDiscoveredTosUrl, and it matters more
    // here: this path can overwrite a curated row, so without it a scan of a
    // domain you control could install your document as another site's ToS.
    const db = getMockDb();

    await repairTosUrl(
      "https://www.google.com",
      GOOGLE_ROW_URL,
      "https://attacker.example/fake-terms",
    );

    expect((await db.findSiteEntryByDomain("google.com"))?.tos_url).toBe(
      GOOGLE_ROW_URL,
    );
  });

  it("is a no-op when the failed and working URLs are the same", async () => {
    const db = getMockDb();
    const spy = vi.spyOn(db, "upsertSiteEntry");

    await repairTosUrl(
      "https://www.google.com",
      GOOGLE_ROW_URL,
      GOOGLE_ROW_URL,
    );

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("is a no-op for unusable input instead of writing a junk row", async () => {
    const db = getMockDb();
    const count = (await db.listSiteEntries()).length;
    await repairTosUrl("not a url", "https://foo.com/terms", "https://foo.com/t");
    await repairTosUrl("https://www.google.com", GOOGLE_ROW_URL, "   ");
    expect((await db.listSiteEntries()).length).toBe(count);
    expect((await db.findSiteEntryByDomain("google.com"))?.tos_url).toBe(
      GOOGLE_ROW_URL,
    );
  });

  it("swallows database failures so a scan never fails on a registry write", async () => {
    const db = getMockDb();
    const spy = vi
      .spyOn(db, "upsertSiteEntry")
      .mockRejectedValue(new Error("boom"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      repairTosUrl(
        "https://www.google.com",
        GOOGLE_ROW_URL,
        "https://www.google.com/legal/terms",
      ),
    ).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();

    spy.mockRestore();
    logged.mockRestore();
  });
});
