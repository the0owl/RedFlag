"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { cn } from "@/lib/utils";

const STEP_MS = 1600;

/** Animated multi-step loading indicator with fading text transitions. */
export function LoadingState() {
  const { dict } = useI18n();
  const steps = [
    dict.loadingSteps.connecting,
    dict.loadingSteps.locating,
    dict.loadingSteps.extracting,
    dict.loadingSteps.analyzing,
    dict.loadingSteps.generating,
  ];
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, STEP_MS);
    return () => clearInterval(id);
  }, [steps.length]);

  return (
    <div className="flex flex-col items-center justify-center gap-6 py-24">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/15" />
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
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
              i <= index ? "bg-primary" : "bg-muted",
            )}
          />
        ))}
      </div>
    </div>
  );
}
