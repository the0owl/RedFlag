"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { cn } from "@/lib/utils";

const STEP_MS = 1600;
/** Backup-model steps advance slower — the retry genuinely takes longer. */
const FALLBACK_STEP_MS = 2600;

/**
 * Animated multi-step loading indicator with fading text transitions.
 *
 * `fallback` switches to the backup-model treatment: its own step copy, a
 * slower cadence, a distinct pulsing icon in the warning colour, and a notice
 * line so the wait reads as "still working, on the spare engine" rather than as
 * the same wait taking suspiciously long. The step index restarts on the
 * switch, because the backup model starts its own pass from the top.
 */
export function LoadingState({ fallback = false }: { fallback?: boolean }) {
  const { dict } = useI18n();
  const steps = fallback
    ? [
        dict.loadingFallback.steps.retrying,
        dict.loadingFallback.steps.analyzing,
        dict.loadingFallback.steps.generating,
      ]
    : [
        dict.loadingSteps.connecting,
        dict.loadingSteps.locating,
        dict.loadingSteps.extracting,
        dict.loadingSteps.analyzing,
        dict.loadingSteps.generating,
      ];
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [fallback]);

  useEffect(() => {
    const id = setInterval(
      () => {
        setIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
      },
      fallback ? FALLBACK_STEP_MS : STEP_MS,
    );
    return () => clearInterval(id);
  }, [steps.length, fallback]);

  const accent = fallback ? "text-[hsl(var(--risk-medium))]" : "text-primary";

  return (
    <div className="flex flex-col items-center justify-center gap-6 py-24">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span
          className={cn(
            "absolute inline-flex h-full w-full rounded-full",
            fallback
              ? "animate-pulse bg-[hsl(var(--risk-medium))]/20"
              : "animate-ping bg-primary/15",
          )}
        />
        {fallback ? (
          <RefreshCw className={cn("h-8 w-8 animate-spin", accent)} />
        ) : (
          <Loader2 className={cn("h-8 w-8 animate-spin", accent)} />
        )}
      </div>
      {fallback && (
        <p
          className="animate-fade-in text-center text-xs text-[hsl(var(--risk-medium))]"
          role="status"
        >
          {dict.loadingFallback.notice}
        </p>
      )}
      <div className="h-6">
        <p key={index} className="animate-fade-in text-sm text-muted-foreground">
          {steps[index]}
        </p>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {steps.map((_, i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 w-1.5 rounded-full transition-colors duration-500",
              i <= index
                ? fallback
                  ? "bg-[hsl(var(--risk-medium))]"
                  : "bg-primary"
                : "bg-muted",
            )}
          />
        ))}
      </div>
    </div>
  );
}
