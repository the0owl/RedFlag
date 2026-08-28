import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { ResultsView } from "@/components/results/results-view";
import { Logo } from "@/components/brand/logo";
import { BackButton } from "@/components/layout/back-button";
import { SiteFooter } from "@/components/layout/site-footer";
import { getDictionary } from "@/i18n";
import { prettyDomain } from "@/lib/utils";
import { scanShareUrl } from "@/lib/share";
import { APP_URL } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Rich link preview for shared scans. Title/description are localized to the
 * language the scan was run in; the preview image comes from the sibling
 * `opengraph-image` route, which Next wires into openGraph/twitter automatically.
 */
export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const scan = await getDb().getScanById(params.id);
  if (!scan) return { title: "Scan not found · ItsFlag AI" };

  const dict = getDictionary(scan.language);
  const domain = prettyDomain(scan.base_url) || scan.base_url;
  const title = `${domain} · ${scan.toxicity_score}/100 · ${dict.common.appName}`;
  const summary = scan.findings_json.summary;
  const description =
    summary.length > 200 ? `${summary.slice(0, 199)}…` : summary;
  const url = scanShareUrl(APP_URL, scan.id);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      type: "article",
      siteName: dict.common.appName,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * Public, read-only view of a completed scan — the target of the "Share
 * result" link. Reuses the live scanner's ResultsView; passing `scanId` keeps
 * the Share affordance available so a visitor can re-share the result.
 */
export default async function PublicScanPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { from?: string };
}) {
  const scan = await getDb().getScanById(params.id);
  if (!scan) notFound();

  // History links carry `?from=history` so back returns to the list. A bare
  // URL means the visitor arrived via a shared link — send them home instead.
  const backHref = searchParams.from === "history" ? "/history" : "/";

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-4">
          <Link href="/" className="transition hover:opacity-80">
            <Logo />
          </Link>
        </div>
      </header>
      <main className="flex-1 px-4 py-10">
        <div className="mx-auto w-full max-w-2xl">
          <BackButton href={backHref} className="mb-4" />
        </div>
        <ResultsView
          result={scan.findings_json}
          baseUrl={scan.base_url}
          scannedUrl={scan.scanned_url}
          createdAt={scan.created_at}
          scanId={scan.id}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
