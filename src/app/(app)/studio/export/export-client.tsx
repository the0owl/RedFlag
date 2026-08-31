"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { drawItem } from "@/lib/studio/render/draw";
import { assetFileName, packCopyBlock } from "@/lib/studio/export-text";
import { TEMPLATES } from "@/lib/studio/render/templates";
import type { ContentPack } from "@/lib/studio/pack";
import { Button } from "@/components/ui/button";

interface Job {
  itemIndex: number;
  slideIndex: number;
  name: string;
}

function jobsFor(pack: ContentPack): Job[] {
  const jobs: Job[] = [];
  pack.items.forEach((item, itemIndex) => {
    item.slides.forEach((slide) => {
      jobs.push({
        itemIndex,
        slideIndex: slide.index,
        name: assetFileName(pack, itemIndex, slide.index),
      });
    });
  });
  return jobs;
}

function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ExportClient({
  pack,
  auto,
}: {
  pack: ContentPack;
  auto: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [jobs] = useState(() => jobsFor(pack));
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = packCopyBlock(pack);

  const runAll = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRunning(true);
    setError(null);
    setDone(0);
    try {
      // measureText lies until the faces are loaded, and a wrong measurement
      // means a wrong fitted size.
      await document.fonts.ready;
      for (const job of jobs) {
        await drawItem(canvas, pack, job.itemIndex, job.slideIndex);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), "image/png"),
        );
        if (!blob) throw new Error(`toBlob failed for ${job.name}`);
        triggerDownload(blob, job.name);
        setDone((n) => n + 1);
        // Browsers throttle a burst of programmatic downloads; a short gap is
        // what makes a set of twenty all land on disk.
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }, [jobs, pack]);

  useEffect(() => {
    if (auto) void runAll();
  }, [auto, runAll]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="font-mono text-lg">{pack.slug}</h1>
        <p className="text-sm text-muted-foreground">{pack.brief}</p>
      </div>

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={runAll} disabled={running}>
          {running
            ? `Exporting ${done}/${jobs.length}…`
            : `Download ${jobs.length} PNGs`}
        </Button>
        <Button
          variant="outline"
          onClick={() => void navigator.clipboard.writeText(copy)}
        >
          Copy all text
        </Button>
        {!running && done > 0 && done === jobs.length && (
          <span className="font-mono text-xs text-muted-foreground">done</span>
        )}
      </div>

      {error && (
        <p className="font-mono text-xs text-[hsl(var(--risk-high))]">{error}</p>
      )}

      <ul className="flex flex-col gap-1">
        {jobs.map((job, i) => {
          const spec = TEMPLATES[pack.items[job.itemIndex].template];
          return (
            <li
              key={job.name}
              className="flex items-center gap-2 font-mono text-xs text-muted-foreground"
            >
              <span className={i < done ? "text-foreground" : ""}>
                {i < done ? "✓" : "·"}
              </span>
              <span className="truncate">{job.name}</span>
              <span className="ml-auto">
                {spec.w}×{spec.h}
              </span>
            </li>
          );
        })}
      </ul>

      <pre className="overflow-x-auto whitespace-pre-wrap rounded-[10px] border border-border p-4 text-xs">
        {copy}
      </pre>
    </div>
  );
}
