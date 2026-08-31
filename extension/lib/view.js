// extension/lib/view.js
import { getCached, sameSite } from "./cache.js";

/**
 * The report the popup shows for the tab it was opened over — never the last
 * scan that happened in some other tab.
 *
 * `currentView` records the most recent scan attempt anywhere, so it counts
 * here only when it belongs to this site; that is what keeps a failure or a
 * fresh result visible on the site it came from. Otherwise the site's own cache
 * entry is the report, so returning to a scanned tab shows it again. A site
 * with neither, or a tab that cannot be scanned at all, has no report.
 */
export async function viewFor(storage, site, lastView) {
  if (!site) return null;
  if (lastView && sameSite(lastView.url, site)) return lastView;
  const cached = await getCached(storage, site);
  return cached ? { ok: true, ...cached, url: site } : null;
}
