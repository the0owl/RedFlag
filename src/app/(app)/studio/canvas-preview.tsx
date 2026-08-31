"use client";

import { useEffect, useRef, useState } from "react";
import { drawItem } from "@/lib/studio/render/draw";
import { TEMPLATES } from "@/lib/studio/render/templates";
import type { ContentPack } from "@/lib/studio/pack";
import { Button } from "@/components/ui/button";

export function CanvasPreview({
  pack,
  itemIndex,
  slideIndex,
  onSlideChange,
}: {
  pack: ContentPack;
  itemIndex: number;
  slideIndex: number;
  onSlideChange: (index: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const item = pack.items[itemIndex];
  const spec = item ? TEMPLATES[item.template] : null;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !item) return;
    let cancelled = false;
    // Fonts must be ready or measureText lies and the fitted size is wrong.
    document.fonts.ready
      .then(() =>
        cancelled ? null : drawItem(canvas, pack, itemIndex, slideIndex),
      )
      .then(() => !cancelled && setError(null))
      .catch((err) => !cancelled && setError(String(err?.message ?? err)));
    return () => {
      cancelled = true;
    };
  }, [pack, itemIndex, slideIndex, item]);

  async function download() {
    const canvas = ref.current;
    if (!canvas || !item) return;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pack.slug}-${item.template}-${slideIndex + 1}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!item || !spec) return null;

  return (
    <div className="flex flex-col gap-3">
      <canvas
        ref={ref}
        className="w-full rounded-[10px] border border-border bg-card"
        style={{ aspectRatio: `${spec.w} / ${spec.h}` }}
        role="img"
        aria-label={item.altText}
      />
      {error && (
        <p className="font-mono text-xs text-[hsl(var(--risk-high))]">{error}</p>
      )}
      <div className="flex items-center gap-2">
        {item.slides.map((slide) => (
          <button
            key={slide.index}
            type="button"
            onClick={() => onSlideChange(slide.index)}
            aria-current={slide.index === slideIndex}
            className={`h-8 w-8 rounded-[8px] border font-mono text-xs ${
              slide.index === slideIndex
                ? "border-foreground bg-foreground text-background"
                : "border-border"
            }`}
          >
            {slide.index + 1}
          </button>
        ))}
        <span className="ml-auto font-mono text-xs text-muted-foreground">
          {spec.w}×{spec.h}
        </span>
        <Button size="sm" onClick={download}>
          Download PNG
        </Button>
      </div>
    </div>
  );
}
