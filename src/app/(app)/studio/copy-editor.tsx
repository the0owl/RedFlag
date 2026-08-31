"use client";

import type { ContentPack, Fact } from "@/lib/studio/pack";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

export function CopyEditor({
  pack,
  itemIndex,
  slideIndex,
  onChange,
  onRegenerate,
  busy,
}: {
  pack: ContentPack;
  itemIndex: number;
  slideIndex: number;
  onChange: (next: ContentPack) => void;
  onRegenerate: () => void;
  busy: boolean;
}) {
  const item = pack.items[itemIndex];
  const slide = item?.slides[slideIndex];
  if (!item || !slide) return null;

  function patchSlide(patch: Record<string, unknown>) {
    const next = structuredClone(pack);
    Object.assign(next.items[itemIndex].slides[slideIndex], patch);
    onChange(next);
  }
  function patchItem(patch: Record<string, unknown>) {
    const next = structuredClone(pack);
    Object.assign(next.items[itemIndex], patch);
    onChange(next);
  }

  const cited = slide.factIds
    .map((id) => pack.facts.find((f) => f.id === id))
    .filter((f): f is Fact => Boolean(f));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">
          Slide {slideIndex + 1} of {item.slides.length}
        </Label>
        <Button
          size="sm"
          variant="outline"
          onClick={onRegenerate}
          disabled={busy}
        >
          {busy ? "Redrafting…" : "Redraft this item"}
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kicker">Kicker</Label>
        <Input
          id="kicker"
          value={slide.kicker ?? ""}
          onChange={(e) => patchSlide({ kicker: e.target.value || undefined })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="headline">Headline</Label>
        <Textarea
          id="headline"
          rows={2}
          value={slide.headline}
          onChange={(e) => patchSlide({ headline: e.target.value })}
        />
        <p className="font-mono text-xs text-muted-foreground">
          {slide.headline.length} / 70
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="body">Body</Label>
        <Textarea
          id="body"
          rows={3}
          value={slide.body ?? ""}
          onChange={(e) => patchSlide({ body: e.target.value || undefined })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="quote">Quoted clause</Label>
        <Textarea
          id="quote"
          rows={3}
          value={slide.quote ?? ""}
          onChange={(e) => patchSlide({ quote: e.target.value || undefined })}
        />
      </div>

      {item.template === "compare-card" && (
        <div className="flex flex-col gap-2">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Comparison (both scores must be facts)
          </Label>
          {[0, 1].map((side) => {
            const current = slide.compare?.[side] ?? { label: "", score: 0 };
            const patchSide = (patch: Partial<typeof current>) => {
              const pair = [
                slide.compare?.[0] ?? { label: "", score: 0 },
                slide.compare?.[1] ?? { label: "", score: 0 },
              ];
              pair[side] = { ...pair[side], ...patch };
              patchSlide({ compare: pair });
            };
            return (
              <div key={side} className="flex gap-2">
                <Input
                  aria-label={`Subject ${side + 1}`}
                  placeholder={side === 0 ? "alpha.com" : "beta.com"}
                  value={current.label}
                  onChange={(e) => patchSide({ label: e.target.value })}
                />
                <Input
                  aria-label={`Score ${side + 1}`}
                  className="w-20"
                  type="number"
                  min={0}
                  max={100}
                  value={current.score}
                  onChange={(e) =>
                    patchSide({ score: Math.round(Number(e.target.value)) })
                  }
                />
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="caption">Caption</Label>
        <Textarea
          id="caption"
          rows={4}
          value={item.caption}
          onChange={(e) => patchItem({ caption: e.target.value })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="hashtags">Hashtags</Label>
        <Input
          id="hashtags"
          value={item.hashtags.join(" ")}
          onChange={(e) =>
            patchItem({
              hashtags: e.target.value.split(/\s+/).filter(Boolean),
            })
          }
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="alt">Alt text (required)</Label>
        <Textarea
          id="alt"
          rows={2}
          value={item.altText}
          onChange={(e) => patchItem({ altText: e.target.value })}
        />
      </div>

      {item.platform === "reddit" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="post-body">Reddit post body (markdown)</Label>
          <Textarea
            id="post-body"
            rows={8}
            value={item.body ?? ""}
            onChange={(e) => patchItem({ body: e.target.value || undefined })}
          />
        </div>
      )}

      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">
          Facts cited
        </Label>
        {cited.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No facts cited on this slide.
          </p>
        ) : (
          cited.map((f) => (
            <p key={f.id} className="font-mono text-xs text-muted-foreground">
              {f.id} = {f.value} — {f.source}
            </p>
          ))
        )}
      </div>
    </div>
  );
}
