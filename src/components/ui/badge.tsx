import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        outline: "border-border text-foreground",
        // Tinted fill plus a same-hue hairline, so severity survives at small
        // sizes without relying on colour alone against the card ground. The
        // `severity-label` utility carries the mono treatment the brand rule
        // asks of a compared value — see globals.css for why it is Latin-only.
        low: "severity-label border-[hsl(var(--risk-low)/0.28)] bg-[hsl(var(--risk-low)/0.10)] text-[hsl(var(--risk-low))]",
        medium:
          "severity-label border-[hsl(var(--risk-medium)/0.3)] bg-[hsl(var(--risk-medium)/0.12)] text-[hsl(var(--risk-medium))]",
        high: "severity-label border-[hsl(var(--risk-high)/0.28)] bg-[hsl(var(--risk-high)/0.10)] text-[hsl(var(--risk-high))]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
