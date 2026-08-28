import { Scanner } from "@/components/scanner/scanner";
import { Landing } from "@/components/landing/landing";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * `/` serves two audiences off one slug: a signed-in user gets the scanner they
 * already have muscle memory for, a visitor gets the landing page. Splitting
 * these into separate routes would have meant a new URL to rank and a redirect
 * for everyone who has the old one bookmarked.
 */
export default async function HomePage() {
  const user = await getSession();
  return user ? <Scanner /> : <Landing />;
}
