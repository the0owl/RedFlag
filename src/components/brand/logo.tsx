import { cn } from "@/lib/utils";

/**
 * Brand mark: an ink staff with a red pennant. Drawn as a single geometric
 * primitive rather than pulled from an icon set, because the flag is the brand
 * and the red in it is the same red the app uses for a high-severity finding.
 * The wordmark stays Latin in both locales for brand consistency.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("h-[22px] w-[22px]", className)}
    >
      {/* Pennant */}
      <path
        d="M7 3.5h11.2c.62 0 .96.72.57 1.2L14.9 9.4a1 1 0 0 0 0 1.25l3.87 4.7c.39.48.05 1.2-.57 1.2H7z"
        fill="hsl(var(--brand))"
      />
      {/* Staff */}
      <rect
        x="4"
        y="2.5"
        width="2.6"
        height="19"
        rx="1.3"
        fill="currentColor"
      />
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
