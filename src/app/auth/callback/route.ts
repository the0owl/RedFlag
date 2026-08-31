import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  RECOVERY_COOKIE,
  RECOVERY_COOKIE_PATH,
  RECOVERY_WINDOW_S,
} from "@/lib/auth/session";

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

/**
 * Reduce `?next=` to a same-site path, defaulting to "/".
 *
 * Concatenating it onto a bare origin is not safe: an origin has no trailing
 * slash, so `next=@evil.com` produces `https://itsflag.com@evil.com/` — userinfo
 * plus a foreign host — and `next=.evil.com` produces the subdomain
 * `itsflag.com.evil.com`. Both send a user who *just authenticated on the real
 * domain* to an attacker's page, which is exactly the setup a fake re-login
 * prompt wants. Resolving against the origin and then requiring the result to
 * still be on it rejects those without needing to enumerate tricks.
 */
function safeNextPath(next: string | null, base: string): string {
  if (!next) return "/";
  try {
    const resolved = new URL(next, `${base}/`);
    if (resolved.origin !== new URL(base).origin) return "/";
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return "/";
  }
}

/** Exchanges the OAuth/magic-link code for a session cookie (live mode). */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const base = publicOrigin(request, origin);
  const next = safeNextPath(searchParams.get("next"), base);

  if (code) {
    const supabase = createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const res = NextResponse.redirect(`${base}${next}`);
      // A link that asked for /reset-password is a recovery link, so mint the
      // one-shot marker resetPassword requires. Scoped to that route and
      // short-lived: it proves *this* navigation came from the mailed link, not
      // that some session exists.
      if (
        next === RECOVERY_COOKIE_PATH ||
        next.startsWith(`${RECOVERY_COOKIE_PATH}?`)
      ) {
        res.cookies.set(RECOVERY_COOKIE, "1", {
          httpOnly: true,
          sameSite: "lax",
          secure: base.startsWith("https://"),
          path: RECOVERY_COOKIE_PATH,
          maxAge: RECOVERY_WINDOW_S,
        });
      }
      return res;
    }
  }
  return NextResponse.redirect(`${base}/login?error=oauth`);
}
