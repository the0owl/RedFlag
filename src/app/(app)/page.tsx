import { Scanner } from "@/components/scanner/scanner";
import type { RecentScan } from "@/components/scanner/recent-scans";
import { Landing } from "@/components/landing/landing";
import { ProBand } from "@/components/pro/pro-band";
import { getSession } from "@/lib/auth/session";
import { isUnlimited } from "@/lib/auth/roles";
import { getServerI18n } from "@/lib/locale";
import { getDb } from "@/lib/db";
import { formatDate, prettyDomain } from "@/lib/utils";
import type { ProRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

/** How many past scans the strip under the form shows. */
const RECENT_LIMIT = 3;

/**
 * `/` serves two audiences off one slug: a signed-in user gets the scanner they
 * already have muscle memory for, a visitor gets the landing page. Splitting
 * these into separate routes would have meant a new URL to rank and a redirect
 * for everyone who has the old one bookmarked.
 *
 * The recent-scan strip and the Pro strip are read here rather than inside the
 * client scanner: the page is already dynamic and already awaiting the session,
 * so folding two more queries into that round trip costs nothing and keeps them
 * out of the client bundle's data-fetching path. A failed read degrades to an
 * empty strip, which `RecentScans` renders as nothing — a history hiccup must
 * not take down the form that is the actual point of the page.
 */
export default async function HomePage() {
  const user = await getSession();
  if (!user) return <Landing />;

  const { dict, locale } = getServerI18n();
  let recentScans: RecentScan[] = [];
  try {
    const scans = await getDb().listScansByUser(user.id);
    recentScans = scans.slice(0, RECENT_LIMIT).map((scan) => ({
      id: scan.id,
      domain: prettyDomain(scan.base_url) || scan.base_url,
      score: scan.toxicity_score,
      when: formatDate(scan.created_at, locale),
      flags: scan.findings_json?.findings?.length ?? 0,
    }));
  } catch {
    recentScans = [];
  }

  // Only the Pro strip needs this, and the strip renders nothing for anyone with
  // unlimited access, so the query is skipped for them rather than discarded.
  let latestRequest: ProRequest | null = null;
  if (!isUnlimited(user)) {
    try {
      latestRequest = await getDb().getLatestProRequest(user.id);
    } catch {
      // Treat an unreadable request as "none". The worst case is offering the
      // ask to someone who already has one open, and `submitProRequest`
      // re-checks that before it writes anything.
      latestRequest = null;
    }
  }

  return (
    <Scanner
      recentScans={recentScans}
      proBand={
        <ProBand
          user={user}
          latestRequest={latestRequest}
          dict={dict}
          locale={locale}
        />
      }
    />
  );
}
