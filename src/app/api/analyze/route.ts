import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { isUnlimited } from "@/lib/auth/roles";
import { runAnalysis, AnalyzeError } from "@/lib/analysis/engine";
import { runWithAiFallbackSignal } from "@/lib/analysis/fallback-signal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A scan fetches a legal document, then waits on a model to read all of it, so
// it routinely runs far past the 10s a serverless function gets by default.
// Vercel caps this at 60s on Hobby and 300s on Pro; 300 asks for the Pro
// ceiling and is clamped down automatically on a smaller plan rather than
// failing the deploy.
export const maxDuration = 300;

const bodySchema = z.object({
  url: z.string().optional(),
  /**
   * The manual "Terms/Privacy URL" field. Kept separate from `url` because it
   * carries an assertion the search bar doesn't: this URL *is* the legal
   * document. Discovery trusts it instead of demanding its path spell "terms" or
   * "privacy" in a language we happen to recognize.
   */
  tos_url: z.string().optional(),
  manual_text: z.string().optional(),
  language: z.enum(["en", "ar"]).default("en"),
});

function fail(code: string, status: number) {
  return NextResponse.json({ error: code }, { status });
}

/**
 * Newline-delimited JSON so the scan can report a mid-flight event — the AI
 * layer switching to the secondary model — while the request is still open. A
 * plain JSON response can't: the client learns nothing until the analysis is
 * over, which is too late to change the loading animation.
 *
 * Line types, in order: an optional `fallback`, then exactly one terminal
 * `result` or `error`. Because the headers are already sent by the time the
 * analysis runs, an analysis failure is an `error` line on a 200 response
 * rather than an HTTP status; only pre-analysis rejections (auth, bad body)
 * still answer with a status code and a plain JSON body.
 */
function ndjson(stream: ReadableStream<Uint8Array>) {
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store, no-transform",
      // Stops proxies from buffering the fallback line until the end.
      "x-accel-buffering": "no",
    },
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail("unauthenticated", 401);

  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return fail("invalidUrl", 400);

  const { url, tos_url, manual_text, language } = parsed.data;
  // A pasted document URL wins over the search-bar value, and tells the engine to
  // trust it rather than re-discovering from the homepage.
  const pastedDocUrl = tos_url?.trim() || "";
  const effectiveUrl = pastedDocUrl || url?.trim() || "";
  const hasUrl = Boolean(effectiveUrl);
  const hasText = Boolean(manual_text && manual_text.trim());
  if (!hasUrl && !hasText) return fail("invalidUrl", 400);

  // Out of credits is not a hard stop: the analysis still runs against the
  // shared cache, and a site someone has already scanned is served for free.
  // Only a cache miss (which would need a paid AI run) fails with noCredits.
  const unlimited = isUnlimited(session);
  const allowFreshAnalysis = unlimited || session.scan_credits > 0;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (payload: unknown) => {
        if (!open) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      try {
        let outcome;
        try {
          outcome = await runWithAiFallbackSignal(
            () => send({ type: "fallback" }),
            () =>
              runAnalysis({
                url: effectiveUrl || undefined,
                manualText: manual_text,
                language,
                allowFreshAnalysis,
                urlIsLegalDoc: Boolean(pastedDocUrl),
              }),
          );
        } catch (err) {
          const code = err instanceof AnalyzeError ? err.code : "scanFailed";
          send({ type: "error", error: code });
          return;
        }

        const db = getDb();

        // Deduct a credit ONLY on a fresh scan, ONLY for non-unlimited users.
        // Cache hits (an unchanged TOS already analyzed) don't consume a credit.
        let creditsLeft: number | null = unlimited
          ? null
          : session.scan_credits;
        if (!unlimited && !outcome.fromCache) {
          const updated = await db.decrementCredits(session.id);
          creditsLeft =
            updated?.scan_credits ?? Math.max(0, session.scan_credits - 1);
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

        send({
          type: "result",
          scanId: scan.id,
          baseUrl: outcome.baseUrl,
          scannedUrl: outcome.scannedUrl,
          result: outcome.result,
          creditsLeft,
          unlimited,
          fromCache: outcome.fromCache,
        });
      } catch (err) {
        console.error("[analyze] unexpected failure:", err);
        send({ type: "error", error: "scanFailed" });
      } finally {
        open = false;
        controller.close();
      }
    },
  });

  return ndjson(stream);
}
