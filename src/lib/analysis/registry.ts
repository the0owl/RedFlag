import { getDb } from "@/lib/db";
import { normalizeSiteEntry } from "@/lib/admin/site-entry";
import { registrableDomain, sameRegistrableDomain } from "./discovery";

/**
 * Adapter between the admin site registry (a database table) and the discovery
 * ladder (a pure module). Passed to `discoverLegalDoc` as `lookupRegistry`, so
 * discovery never imports the database itself.
 *
 * A registered site with no ToS URL yet resolves to null, which drops the scan
 * through to the curated file and then the live ladder — exactly as if the site
 * were unregistered.
 */
export async function lookupRegistryTosUrl(
  domain: string,
): Promise<string | null> {
  const entry = await getDb().findSiteEntryByDomain(domain);
  return entry?.tos_url?.trim() || null;
}

/**
 * Display name for an auto-registered site: the domain's first label, title-
 * cased ("acme.com" -> "Acme"). Same rule the curated seed rows use, so an
 * auto-discovered row is indistinguishable in shape from a curated one. An
 * admin can rename it afterwards; nothing here ever overwrites that.
 */
export function siteNameFromDomain(domain: string): string {
  const label = domain.split(".")[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Register the ToS URL a live scan just discovered, so the next user who scans
 * this site resolves it from the registry (discovery rung 2) instead of paying
 * for the probe / scrape / LLM-pick ladder again.
 *
 * Called only after the fetched document has *validated* as legal text — a
 * merely reachable URL proves nothing, and a wrong row would poison every later
 * scan of that domain.
 *
 * An existing non-empty `tos_url` is never overwritten: curated seed rows and
 * admin corrections outrank a heuristic discovery. A registered site whose ToS
 * URL is still null does get filled in, keeping the admin's name.
 *
 * An auto-discovered row must point at a ToS on the *same registrable domain*
 * as the site scanned. Admin-entered rows are deliberately allowed to cross
 * domains (reddit.com's agreement lives on redditinc.com), but this path is
 * driven by whatever URL an unprivileged user handed us, and `site_registry` is
 * shared by every user. Without the check, scanning a domain you control lets
 * you install your own document as the canonical ToS that other people's scans
 * resolve to and get judged against. Losing the occasional cross-domain
 * cache warm-up is the right trade: the scan still succeeds, it just isn't
 * memoized, and an admin can add the row by hand.
 *
 * Failures are logged and swallowed. This is a cache warm-up; a scan the user
 * already paid for must not fail because a registry write did.
 */
export async function recordDiscoveredTosUrl(
  siteUrl: string,
  tosUrl: string,
): Promise<void> {
  try {
    const domain = registrableDomain(siteUrl);
    if (!domain) return;
    if (!sameRegistrableDomain(siteUrl, tosUrl)) return;

    // Reuse the admin form's normalizer so an auto row is byte-identical in
    // shape to a hand-entered one (derived domain, tidied URLs).
    const normalized = normalizeSiteEntry({
      name: siteNameFromDomain(domain),
      // The origin, not the scanned path: `site_url` identifies the site.
      siteUrl: new URL(siteUrl).origin,
      tosUrl,
    });
    if (!normalized.ok || !normalized.value.tos_url) return;

    const db = getDb();
    const existing = await db.findSiteEntryByDomain(domain);
    if (existing?.tos_url?.trim()) return;

    await db.upsertSiteEntry({
      ...normalized.value,
      // Preserve an admin-chosen name on a row that was registered without a
      // ToS URL; only supply ours when the site is genuinely new.
      name: existing?.name?.trim() || normalized.value.name,
      site_url: existing?.site_url?.trim() || normalized.value.site_url,
    });
  } catch (err) {
    console.error(
      "[registry] failed to record discovered ToS url:",
      siteUrl,
      err instanceof Error ? err.message : String(err),
    );
  }
}

/**
 * Replace a registry ToS URL that a scan just proved wrong.
 *
 * The one path allowed to overwrite a non-empty `tos_url`, and it earns that by
 * being narrow: `brokenUrl` must still be exactly what the row holds. The engine
 * only calls this after fetching that URL, failing content validation on it, and
 * then resolving a document elsewhere via the discovery ladder — so the row is
 * being corrected with evidence, not with a competing guess.
 *
 * Compare-and-swap rather than a blind write because the row can change under
 * us. It happened during the investigation that produced this function: the
 * adobe.com row was fixed by hand minutes after a scan read the broken value.
 * Writing anyway would undo an admin's correction using a document discovered
 * against the URL they had already replaced.
 *
 * The same-domain fence from {@link recordDiscoveredTosUrl} applies unchanged,
 * and matters more here: this path *can* overwrite a curated row, so without it
 * scanning a domain you control would let you install your own document as the
 * canonical ToS every other user's scan of that site resolves to.
 *
 * A domain with no row is left alone — nothing failed there, so registering the
 * site is {@link recordDiscoveredTosUrl}'s job under its own rules. Failures are
 * logged and swallowed: this is cache maintenance, not the user's scan.
 */
export async function repairTosUrl(
  siteUrl: string,
  brokenUrl: string,
  workingUrl: string,
): Promise<void> {
  try {
    const domain = registrableDomain(siteUrl);
    if (!domain) return;
    const broken = brokenUrl.trim();
    if (!broken || broken === workingUrl.trim()) return;
    if (!sameRegistrableDomain(siteUrl, workingUrl)) return;

    const normalized = normalizeSiteEntry({
      name: siteNameFromDomain(domain),
      siteUrl: new URL(siteUrl).origin,
      tosUrl: workingUrl,
    });
    if (!normalized.ok || !normalized.value.tos_url) return;

    const db = getDb();
    const existing = await db.findSiteEntryByDomain(domain);
    // Only the value this scan actually disproved. Anything else — an empty
    // column, a URL an admin has since changed, a curated-file entry with no row
    // behind it — is not ours to touch.
    if (existing?.tos_url?.trim() !== broken) return;

    await db.upsertSiteEntry({
      ...normalized.value,
      name: existing.name?.trim() || normalized.value.name,
      site_url: existing.site_url?.trim() || normalized.value.site_url,
    });
    // Logged like the rest of this module's diagnostics (stderr, so hosting
    // captures it): a row changing under everyone's scans is worth a trace.
    console.error(
      "[registry] repaired ToS url:",
      domain,
      `${broken} -> ${normalized.value.tos_url}`,
    );
  } catch (err) {
    console.error(
      "[registry] failed to repair ToS url:",
      siteUrl,
      err instanceof Error ? err.message : String(err),
    );
  }
}
