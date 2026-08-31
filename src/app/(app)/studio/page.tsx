import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getStudioStore } from "@/lib/studio/store";
import { resolveImageConfig } from "@/lib/ai/image";
import { buildFactPack } from "@/lib/studio/facts";
import { IMAGE_DIRECTIONS } from "@/lib/studio/prompts/image";
import { BackButton } from "@/components/layout/back-button";
import { StudioClient } from "./studio-client";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "superadmin") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--risk-high)/0.12)]">
          <ShieldAlert className="h-7 w-7 text-[hsl(var(--risk-high))]" />
        </div>
        <p className="text-muted-foreground">
          The content studio is superadmin only.
        </p>
        <BackButton href="/" />
      </div>
    );
  }

  const [packs, factPack, scans, imageConfig] = await Promise.all([
    getStudioStore().listPacks(),
    buildFactPack(),
    getDb().listAllScans(),
    resolveImageConfig(),
  ]);

  return (
    <StudioClient
      packs={packs}
      facts={factPack.facts}
      imageReady={imageConfig !== null}
      directions={IMAGE_DIRECTIONS.map((d) => ({ id: d.id, label: d.label }))}
      scans={scans.slice(0, 50).map((s) => ({
        id: s.id,
        label: `${s.base_url} — ${s.toxicity_score}`,
      }))}
    />
  );
}
