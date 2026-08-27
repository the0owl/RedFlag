import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

import type { LegalBlock } from "@/lib/legal/types";
import { cn } from "@/lib/utils";

import { RichText } from "./rich-text";

const CALLOUT_TONES = {
  info: {
    Icon: Info,
    frame: "border-border bg-muted/50",
    icon: "text-muted-foreground",
  },
  warn: {
    Icon: AlertTriangle,
    frame: "border-[hsl(var(--risk-high)/0.35)] bg-[hsl(var(--risk-high)/0.06)]",
    icon: "text-[hsl(var(--risk-high))]",
  },
  good: {
    Icon: CheckCircle2,
    frame: "border-[hsl(var(--risk-low)/0.35)] bg-[hsl(var(--risk-low)/0.06)]",
    icon: "text-[hsl(var(--risk-low))]",
  },
} as const;

/**
 * Renders one content block of a legal document.
 *
 * The project has no typography plugin, so every element is styled explicitly.
 * Spacing lives on the parent list, not here, so blocks compose predictably.
 */
export function LegalBlockView({ block }: { block: LegalBlock }) {
  switch (block.kind) {
    case "p":
      return (
        <p className="text-[15px] leading-7 text-muted-foreground">
          <RichText text={block.text} />
        </p>
      );

    case "subheading":
      return (
        <h3 className="pt-2 text-[15px] font-semibold tracking-tight text-foreground">
          {block.text}
        </h3>
      );

    case "list": {
      const List = block.ordered ? "ol" : "ul";
      return (
        <List
          className={cn(
            "space-y-2 ps-5 text-[15px] leading-7 text-muted-foreground marker:text-muted-foreground/60",
            block.ordered ? "list-decimal" : "list-disc",
          )}
        >
          {block.items.map((item, index) => (
            <li key={index}>
              <RichText text={item} />
            </li>
          ))}
        </List>
      );
    }

    case "callout": {
      const { Icon, frame, icon } = CALLOUT_TONES[block.tone];
      return (
        <div className={cn("rounded-2xl border p-4 sm:p-5", frame)}>
          <div className="flex items-start gap-3">
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", icon)} aria-hidden="true" />
            <div className="min-w-0 space-y-1.5">
              <p className="text-sm font-semibold text-foreground">{block.title}</p>
              <p className="text-sm leading-6 text-muted-foreground">
                <RichText text={block.text} />
              </p>
            </div>
          </div>
        </div>
      );
    }

    case "table":
      return (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table
            className={cn(
              "w-full border-collapse text-start text-sm",
              block.head.length > 2 && "min-w-[34rem]",
            )}
          >
            <thead>
              <tr className="bg-muted/60">
                {block.head.map((cell, index) => (
                  <th
                    key={index}
                    scope="col"
                    className="border-b border-border px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-foreground"
                  >
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-border/60 last:border-0">
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className={cn(
                        "px-4 py-3 align-top leading-6",
                        cellIndex === 0
                          ? "font-medium text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      <RichText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}
