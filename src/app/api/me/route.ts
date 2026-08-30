import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { meResponseFor } from "@/lib/auth/me";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  return NextResponse.json(meResponseFor(session));
}
