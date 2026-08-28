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

  const accent = fallback ? "text-[hsl(var(--risk-medium))]" : "text-muted-foreground";
  // Fill the rule up to and including the current step.
  const progress = ((index + 1) / steps.length) * 100;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-16 sm:pt-24">
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {fallback ? (
          <RefreshCw className={cn("h-3 w-3 animate-spin", accent)} />
        ) : (
          <Loader2 className={cn("h-3 w-3 animate-spin", accent)} />
        )}
        <span>{dict.hero.badge}</span>
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-4">
        <p
          key={index}
          className="animate-fade-in text-lg font-medium tracking-[-0.02em] text-foreground"
          role="status"
        >
          {steps[index]}
        </p>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {index + 1} / {steps.length}
        </span>
      </div>

      <div className="mt-4 h-px w-full bg-border" aria-hidden>
        <div
          className={cn(
            "h-px transition-[width] duration-700 ease-out",
            fallback ? "bg-[hsl(var(--risk-medium))]" : "bg-foreground",
          )}
          style={{ width: `${progress}%` }}
        />
      </div>

      {fallback && (
        <div className="mt-8 rounded-lg border border-[hsl(var(--risk-medium)/0.35)] bg-[hsl(var(--risk-medium)/0.08)] p-4">
          <p
            className="animate-fade-in text-sm text-[hsl(var(--risk-medium))]"
            role="status"
          >
            {dict.loadingFallback.notice}
          </p>
        </div>
      )}
    </div>
  );
}
