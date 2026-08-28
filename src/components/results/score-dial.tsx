import { riskLevelFromScore } from "@/lib/types";
import { cn } from "@/lib/utils";

const TICKS = 44;
const START_DEG = 135;
const SWEEP_DEG = 270;

/**
 * Toxicity gauge. Reads as an instrument rather than a progress ring: 44 radial
 * ticks over a 270-degree arc, with the filled run coloured by risk level and a
 * hairline arc underneath for precise reading.
 *
 * The fill animates as a CSS delay cascade across the ticks, which needs no JS
 * and no scroll or frame work. Under `prefers-reduced-motion` the global reduce
 * block in globals.css collapses the durations, so the gauge lands already
 * filled instead of the reading being lost.
 *
 * This component is also the app's most-shared image, so it is deliberately the
 * one place where the number is set large in mono.
 */
export function ScoreDial({
  score,
  size = 208,
  className,
}: {
  score: number;
  size?: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const level = riskLevelFromScore(clamped);
  const color = `hsl(var(--risk-${level}))`;

  const cx = size / 2;
  const cy = size / 2;
  const outer = size / 2 - 4;
  const inner = outer - size * 0.075;
  const arcR = inner - size * 0.038;

  // Ticks fill from the start of the arc up to the score.
  const filledCount = Math.round((clamped / 100) * TICKS);

  const point = (radius: number, deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)] as const;
  };

  const [ax, ay] = point(arcR, START_DEG);
  const [bx, by] = point(arcR, START_DEG + SWEEP_DEG);
  const arcPath = `M ${ax} ${ay} A ${arcR} ${arcR} 0 1 1 ${bx} ${by}`;

  return (
    <div
      className={cn("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} role="img" aria-label={`${clamped} of 100`}>
        {/* Hairline reference arc */}
        <path
          d={arcPath}
          fill="none"
          stroke="hsl(var(--border))"
          strokeWidth={1}
        />
        {Array.from({ length: TICKS }, (_, i) => {
          const deg = START_DEG + (i / (TICKS - 1)) * SWEEP_DEG;
          const [x1, y1] = point(inner, deg);
          const [x2, y2] = point(outer, deg);
          const on = i < filledCount;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={size * 0.017}
              strokeLinecap="round"
              stroke={on ? color : "hsl(var(--border))"}
              style={
                on
                  ? {
                      animation: "fade-in 320ms ease-out both",
                      animationDelay: `${i * 14}ms`,
                    }
                  : undefined
              }
            />
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="font-mono text-[2.75rem] font-medium leading-none tracking-[-0.04em]"
          style={{ color }}
        >
          {clamped}
        </span>
        <span className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          / 100
        </span>
      </div>
    </div>
  );
}
