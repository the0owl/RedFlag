import { getDb } from "@/lib/db";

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
