import { Flag } from "lucide-react";
import { cn } from "@/lib/utils";

/** Minimal brand mark. The wordmark stays Latin for brand consistency. */
export function Logo({
  className,
  showText = true,
}: {
  className?: string;
  showText?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-soft">
        <Flag className="h-[18px] w-[18px]" strokeWidth={2.25} />
      </span>
      {showText && (
        <span className="text-[15px] font-semibold tracking-tight">
          ItsFlag <span className="text-muted-foreground">AI</span>
        </span>
      )}
    </span>
  );
}
