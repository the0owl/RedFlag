import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Resolve the public origin to redirect back to. Behind a reverse proxy
 * (Render, etc.) the Node server is reached on an internal address like
 * http://localhost:10000, so `new URL(request.url).origin` points there and
 * would bounce the user to localhost. Trust the proxy's forwarded host/proto
 * headers to rebuild the real external URL; fall back to the request origin
 * for local dev, where those headers are absent.
 */
function publicOrigin(request: Request, fallback: string): string {
  const host = request.headers.get("x-forwarded-host");
  if (!host) return fallback;
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/** Exchanges the OAuth/magic-link code for a session cookie (live mode). */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";
  const base = publicOrigin(request, origin);

  if (code) {
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${base}${next}`);
    }
  }
  return NextResponse.redirect(`${base}/login?error=oauth`);
}
