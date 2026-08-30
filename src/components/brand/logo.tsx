import { cn } from "@/lib/utils";

/**
 * Brand mark: an ink staff carrying a Flag Red pennant with a swallowtail cut.
 *
 * The geometry is copied verbatim from the master at
 * `brand/logo/itsflag-mark.svg` — 32-unit grid, staff 3.4u × 26u with fully
 * rounded caps (r = 1.7u), pennant top-weighted with a 5u swallowtail whose
 * apex is softened by a quadratic curve. The brand guidelines forbid redrawing
 * the mark, so this component must stay a transcription, not an approximation:
 * if the master changes, change the two `d`/`rect` values here to match.
 *
 * The two fills are the only deviation, and they are deliberate. The master
 * hard-codes `#171A21` / `#C32228`; here the staff takes `currentColor` so it
 * flips to paper on a dark ground (matching `itsflag-mark-on-dark.svg`) and the
 * pennant reads `--brand`, which is the same red as `--risk-high`. That is the
 * point of the mark: the logo is the severity scale's top rung.
 *
 * The wordmark stays Latin in both locales, including Arabic RTL layouts.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("h-[22px] w-[22px]", className)}
    >
      {/* Pennant — Flag Red, the finding */}
      <path
        d="M9.4 5H26l-4.01 6.58q-.99 1.62 0 3.24L26 21.4H9.4Z"
        fill="hsl(var(--brand))"
      />
      {/* Staff — ink, the tool */}
      <rect x="6" y="3" width="3.4" height="26" rx="1.7" fill="currentColor" />
    </svg>
  );
}

export function Logo({
  className,
  showText = true,
}: {
  className?: string;
  showText?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className="text-foreground" />
      {showText && (
        <span className="text-[15px] font-semibold leading-none tracking-[-0.02em]">
          ItsFlag
          <span className="ms-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
            AI
          </span>
        </span>
      )}
    </span>
  );
}
