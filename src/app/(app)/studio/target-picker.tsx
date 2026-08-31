"use client";

import { TEMPLATES, templatesFor } from "@/lib/studio/render/templates";
import { PLATFORMS, type Platform, type TemplateId } from "@/lib/studio/pack";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export interface Target {
  platform: Platform;
  template: TemplateId;
  cut: "dark" | "paper";
  slideCount: number;
}

const PLATFORM_LABEL: Record<Platform, string> = {
  instagram: "Instagram",
  x: "X",
  reddit: "Reddit",
  linkedin: "LinkedIn",
  shorts: "Shorts / TikTok",
};

/**
 * Toggle a template on, and it becomes a target. The cut alternates by default —
 * the feed rhythm rule says a grid of nine dark posts reads as one dark
 * rectangle, so the picker starts you off alternating rather than hoping you
 * remember.
 */
export function TargetPicker({
  value,
  onChange,
}: {
  value: Target[];
  onChange: (next: Target[]) => void;
}) {
  const isOn = (id: TemplateId) => value.some((t) => t.template === id);

  function toggle(id: TemplateId) {
    if (isOn(id)) {
      onChange(value.filter((t) => t.template !== id));
      return;
    }
    const spec = TEMPLATES[id];
    onChange([
      ...value,
      {
        platform: spec.platform,
        template: id,
        cut: value.length % 2 === 0 ? "dark" : "paper",
        slideCount: spec.multiSlide ? 5 : 1,
      },
    ]);
  }

  return (
    <div className="flex flex-col gap-4">
      {PLATFORMS.map((platform) => (
        <div key={platform} className="flex flex-col gap-2">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            {PLATFORM_LABEL[platform]}
          </Label>
          <div className="flex flex-wrap gap-2">
            {templatesFor(platform).map((spec) => (
              <button
                key={spec.id}
                type="button"
                onClick={() => toggle(spec.id)}
                aria-pressed={isOn(spec.id)}
                className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                  isOn(spec.id)
                    ? "border-foreground bg-foreground text-background"
                    : "border-border hover:bg-muted"
                }`}
              >
                {spec.label}
                <span className="ml-2 font-mono text-[11px] opacity-60">
                  {spec.w}×{spec.h}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((t) => (
            <Badge key={t.template} variant="secondary" className="font-mono">
              {t.template} · {t.cut}
              {t.slideCount > 1 ? ` · ${t.slideCount}` : ""}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
