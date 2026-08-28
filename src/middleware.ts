import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

const MOCK_SESSION_COOKIE = "itsflag_session";

/**
 * Pages that require a signed-in user. Others (the landing page at `/`, login,
 * scan, auth) are public. `/` is public because it renders the landing page for
 * visitors and the scanner for signed-in users, decided in the page itself.
 */
function isProtectedPath(pathname: string): boolean {
  return ["/history", "/admin", "/profile"].some(
    (p) => pathname === p || pathname.startsWith(p + "/"),
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!isProtectedPath(pathname)) return NextResponse.next();

  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  let response = NextResponse.next({ request });
  let authed = false;

  if (supabaseConfigured) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(
            cookiesToSet: {
              name: string;
              value: string;
              options: CookieOptions;
            }[],
          ) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value),
            );
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      },
    );
    const {
      data: { user },
    } = await supabase.auth.getUser();
    authed = Boolean(user);
  } else {
    // Mock mode: presence of the demo session cookie is enough.
    authed = Boolean(request.cookies.get(MOCK_SESSION_COOKIE)?.value);
  }

  if (!authed) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirect", pathname);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // Run on everything except static assets, auth callback, login, public
  // scan pages, API routes, and files with an extension.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|auth|login|scan|api|.*\\.).*)",
  ],
};
