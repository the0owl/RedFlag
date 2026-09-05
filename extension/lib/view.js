// extension/lib/view.js
import { getCached, getFailure, sameSite } from "./cache.js";

/**
 * The report the popup shows for the tab it was opened over — never the last
 * scan that happened in some other tab.
 *
 * `currentView` records the most recent scan attempt anywhere, so it counts
 * here only when it belongs to this site; that is what keeps a failure or a
 * fresh result visible on the site it came from. Otherwise the site's own record
 * is the report: a cached score, or failing that the remembered reason there is
 * no score. A site with neither, or a tab that cannot be scanned at all, has no
 * report.
 */
export async function viewFor(storage, site, lastView) {
  if (!site) return null;
  if (lastView && sameSite(lastView.url, site)) return lastView;
  const cached = await getCached(storage, site);
  if (cached) return { ok: true, ...cached, url: site };
  // "No scan yet for this site" would be a worse answer than the one we have:
  // this site was scanned, and it has no terms to score.
  const failed = await getFailure(storage, site);
  return failed ? { ok: false, error: failed.error, url: site } : null;
}
