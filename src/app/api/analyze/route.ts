import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { isUnlimited } from "@/lib/auth/roles";
import { runAnalysis, AnalyzeError } from "@/lib/analysis/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  url: z.string().optional(),
  manual_text: z.string().optional(),
  language: z.enum(["en", "ar"]).default("en"),
});

function fail(code: string, status: number) {
  return NextResponse.json({ error: code }, { status });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail("unauthenticated", 401);

  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return fail("invalidUrl", 400);

  const { url, manual_text, language } = parsed.data;
  const hasUrl = Boolean(url && url.trim());
  const hasText = Boolean(manual_text && manual_text.trim());
  if (!hasUrl && !hasText) return fail("invalidUrl", 400);

  // Out of credits is not a hard stop: the analysis still runs against the
  // shared cache, and a site someone has already scanned is served for free.
  // Only a cache miss (which would need a paid AI run) fails with noCredits.
  const unlimited = isUnlimited(session);
  const allowFreshAnalysis = unlimited || session.scan_credits > 0;

  let outcome;
  try {
    outcome = await runAnalysis({
      url,
      manualText: manual_text,
      language,
      allowFreshAnalysis,
    });
  } catch (err) {
    const code = err instanceof AnalyzeError ? err.code : "scanFailed";
    return fail(code, code === "noCredits" ? 402 : 422);
  }

  const db = getDb();

  // Deduct a credit ONLY on a fresh scan, ONLY for non-unlimited users. Cache
  // hits (an unchanged TOS already analyzed) don't consume a credit.
  let creditsLeft: number | null = unlimited ? null : session.scan_credits;
  if (!unlimited && !outcome.fromCache) {
    const updated = await db.decrementCredits(session.id);
    creditsLeft = updated?.scan_credits ?? Math.max(0, session.scan_credits - 1);
  }

  const scan = await db.createScan({
    user_id: session.id,
    base_url: outcome.baseUrl,
    scanned_url: outcome.scannedUrl,
    toxicity_score: outcome.result.toxicity_score,
    findings_json: outcome.result,
    language,
    canonical_url: outcome.canonicalUrl,
    content_hash: outcome.contentHash,
    effective_date: outcome.effectiveDate,
  });

  return NextResponse.json({
    scanId: scan.id,
    baseUrl: outcome.baseUrl,
    scannedUrl: outcome.scannedUrl,
    result: outcome.result,
    creditsLeft,
    unlimited,
    fromCache: outcome.fromCache,
  });
}
