import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { ResultsView } from "@/components/results/results-view";
import { Logo } from "@/components/brand/logo";

export const dynamic = "force-dynamic";

/**
 * Public, read-only view of a completed scan. No auth required — this is
 * the target of the "Share result" link. Reuses the same ResultsView as
 * the live scanner, but without Share/credit affordances.
 */
export default async function PublicScanPage({
  params,
}: {
  params: { id: string };
}) {
  const scan = await getDb().getScanById(params.id);
  if (!scan) notFound();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-4">
          <Link href="/" className="transition hover:opacity-80">
            <Logo />
          </Link>
        </div>
      </header>
      <main className="flex-1 px-4 py-10">
        <ResultsView
          result={scan.findings_json}
          baseUrl={scan.base_url}
          scannedUrl={scan.scanned_url}
          createdAt={scan.created_at}
        />
      </main>
    </div>
  );
}
