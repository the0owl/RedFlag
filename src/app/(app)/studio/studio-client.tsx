"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addPlateAction,
  deletePackAction,
  draftPack,
  regenerateItemAction,
  savePackAction,
} from "@/lib/studio/actions";
import type { ContentPack, Fact, PackSummary } from "@/lib/studio/pack";
import { TYPE_SCALE_MAX, TYPE_SCALE_MIN } from "@/lib/studio/pack";
import type { Violation } from "@/lib/studio/validate";
import { TEMPLATES } from "@/lib/studio/render/templates";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TargetPicker, type Target } from "./target-picker";
import { CanvasPreview } from "./canvas-preview";
import { CopyEditor } from "./copy-editor";

export function StudioClient({
  packs,
  facts,
  imageReady,
  directions,
  scans,
}: {
  packs: PackSummary[];
  facts: Fact[];
  imageReady: boolean;
  directions: Array<{ id: string; label: string }>;
  scans: Array<{ id: string; label: string }>;
}) {
  const [brief, setBrief] = useState("");
  const [locale, setLocale] = useState<"en" | "ar">("en");
  const [scanId, setScanId] = useState("");
  const [targets, setTargets] = useState<Target[]>([]);
  const [pack, setPack] = useState<ContentPack | null>(null);
  const [violations, setViolations] = useState<Violation[]>([]);
  const [itemIndex, setItemIndex] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [direction, setDirection] = useState(directions[0]?.id ?? "");
  const [pending, start] = useTransition();

  function run(label: string, fn: () => Promise<void>) {
    start(async () => {
      try {
        await fn();
      } catch (err) {
        toast.error(
          `${label}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });
  }

  const currentItem = pack?.items[itemIndex];
  const plateAllowedHere =
    currentItem !== undefined && TEMPLATES[currentItem.template]?.plate === true;

  return (
    <div className="mx-auto grid max-w-[1600px] gap-6 px-4 py-8 lg:grid-cols-[320px_minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Brief</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Textarea
              rows={4}
              placeholder="What is this set about?"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />
            <div className="flex gap-2">
              {(["en", "ar"] as const).map((code) => (
                <Button
                  key={code}
                  size="sm"
                  variant={locale === code ? "default" : "outline"}
                  onClick={() => setLocale(code)}
                >
                  {code.toUpperCase()}
                </Button>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="scan">Ground in one scan (optional)</Label>
              <select
                id="scan"
                className="h-9 rounded-[8px] border border-border bg-background px-2 text-sm"
                value={scanId}
                onChange={(e) => setScanId(e.target.value)}
              >
                <option value="">Whole corpus</option>
                {scans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <TargetPicker value={targets} onChange={setTargets} />
            <Button
              disabled={pending || !brief.trim() || targets.length === 0}
              onClick={() =>
                run("Draft failed", async () => {
                  const result = await draftPack({
                    brief,
                    locale,
                    targets,
                    scanId: scanId || undefined,
                  });
                  setPack(result.pack);
                  setViolations(result.violations);
                  setItemIndex(0);
                  setSlideIndex(0);
                })
              }
            >
              {pending ? "Drafting…" : "Draft"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Facts available</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {facts.map((f) => (
              <p key={f.id} className="font-mono text-xs text-muted-foreground">
                {f.value} — {f.label}
              </p>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Library</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {packs.length === 0 && (
              <p className="text-sm text-muted-foreground">No packs yet.</p>
            )}
            {packs.map((p) => (
              <div key={p.slug} className="flex items-center gap-2">
                <a
                  className="flex-1 truncate font-mono text-xs hover:underline"
                  href={`/studio/export?pack=${p.slug}`}
                >
                  {p.slug}
                </a>
                <span className="font-mono text-xs text-muted-foreground">
                  {p.itemCount}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    run("Delete failed", async () => {
                      await deletePackAction(p.slug);
                      toast.success(`Deleted ${p.slug}`);
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        {pack && currentItem ? (
          <>
            <div className="flex flex-wrap gap-2">
              {pack.items.map((item, i) => (
                <Button
                  key={`${item.template}-${i}`}
                  size="sm"
                  variant={i === itemIndex ? "default" : "outline"}
                  onClick={() => {
                    setItemIndex(i);
                    setSlideIndex(0);
                  }}
                >
                  {TEMPLATES[item.template].label}
                </Button>
              ))}
            </div>
            <CanvasPreview
              pack={pack}
              itemIndex={itemIndex}
              slideIndex={slideIndex}
              onSlideChange={setSlideIndex}
            />
            {violations.length > 0 && (
              <div className="rounded-[10px] border border-[hsl(var(--risk-high)/0.4)] p-3">
                <p className="mb-1 text-sm font-medium">
                  {violations.length} blocking issue
                  {violations.length === 1 ? "" : "s"}
                </p>
                {violations.map((v, i) => (
                  <p key={i} className="font-mono text-xs text-muted-foreground">
                    [{v.code}] {v.message}
                  </p>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setPack({
                    ...pack,
                    items: pack.items.map((it, i) =>
                      i === itemIndex
                        ? { ...it, cut: it.cut === "dark" ? "paper" : "dark" }
                        : it,
                    ),
                  })
                }
              >
                Cut: {currentItem.cut}
              </Button>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Type
                <input
                  type="range"
                  aria-label="Type size"
                  min={TYPE_SCALE_MIN}
                  max={TYPE_SCALE_MAX}
                  step={0.05}
                  value={currentItem.typeScale}
                  className="w-28 accent-foreground"
                  onChange={(e) => {
                    const typeScale = Number(e.target.value);
                    setPack({
                      ...pack,
                      items: pack.items.map((it, i) =>
                        i === itemIndex ? { ...it, typeScale } : it,
                      ),
                    });
                  }}
                />
                <span className="w-10 font-mono">
                  {Math.round(currentItem.typeScale * 100)}%
                </span>
              </label>
              <select
                aria-label="Image direction"
                disabled={!imageReady}
                className="h-9 rounded-[8px] border border-border bg-background px-2 text-sm disabled:opacity-50"
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
              >
                {directions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                disabled={pending || !plateAllowedHere || !imageReady}
                title={
                  !imageReady
                    ? "No image provider configured"
                    : plateAllowedHere
                      ? undefined
                      : "This template has no plate region"
                }
                onClick={() =>
                  run("Plate failed", async () => {
                    const saved = await savePackAction(pack);
                    if (!saved.ok) {
                      setViolations(saved.violations);
                      toast.error(
                        "Fix the blocking issues before adding a plate",
                      );
                      return;
                    }
                    const next = await addPlateAction({
                      slug: pack.slug,
                      itemIndex,
                      direction,
                    });
                    setPack(next);
                    toast.success("Plate generated");
                  })
                }
              >
                Generate plate
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  run("Save failed", async () => {
                    const result = await savePackAction(pack);
                    if (result.ok) {
                      setViolations([]);
                      toast.success(`Saved ${result.slug}`);
                    } else {
                      setViolations(result.violations);
                      toast.error(
                        `${result.violations.length} blocking issue(s)`,
                      );
                    }
                  })
                }
              >
                Save pack
              </Button>
              <a
                className="text-sm underline"
                href={`/studio/export?pack=${pack.slug}`}
              >
                Export all
              </a>
            </div>
            {!imageReady && (
              <p className="text-xs text-muted-foreground">
                No image provider configured — plates are unavailable. Add a base
                URL, model and key in{" "}
                <a className="underline" href="/admin">
                  Admin → Image provider
                </a>
                . Type-only templates work without one.
              </p>
            )}
          </>
        ) : (
          <div className="flex h-full min-h-[400px] items-center justify-center rounded-[10px] border border-dashed border-border">
            <p className="text-sm text-muted-foreground">
              Write a brief, pick some formats, press Draft.
            </p>
          </div>
        )}
      </div>

      <div>
        {pack && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Copy</CardTitle>
            </CardHeader>
            <CardContent>
              <CopyEditor
                pack={pack}
                itemIndex={itemIndex}
                slideIndex={slideIndex}
                busy={pending}
                onChange={setPack}
                onRegenerate={() =>
                  run("Redraft failed", async () => {
                    const saved = await savePackAction(pack);
                    if (!saved.ok) {
                      setViolations(saved.violations);
                      toast.error("Fix the blocking issues first");
                      return;
                    }
                    const next = await regenerateItemAction({
                      slug: pack.slug,
                      itemIndex,
                    });
                    setPack(next);
                  })
                }
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
