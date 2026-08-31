import { redirect, notFound } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getStudioStore } from "@/lib/studio/store";
import { ExportClient } from "./export-client";

export const dynamic = "force-dynamic";

export default async function ExportPage({
  searchParams,
}: {
  searchParams: { pack?: string; auto?: string };
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  // 404 rather than an access-denied panel: this route must not confirm a slug
  // to a signed-in non-superadmin.
  if (user.role !== "superadmin") notFound();

  const slug = searchParams.pack?.trim();
  if (!slug) notFound();
  const pack = await getStudioStore().getPack(slug);
  if (!pack) notFound();

  return <ExportClient pack={pack} auto={searchParams.auto === "1"} />;
}
