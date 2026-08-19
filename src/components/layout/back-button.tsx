"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/providers/i18n-provider";
import { cn } from "@/lib/utils";

/**
 * Consistent "go back" affordance, placed top-left of a page's content above
 * the heading. Pass `href` to navigate to a route, or `onClick` for screens
 * whose previous view is component state rather than a URL.
 */
type BackButtonProps = { className?: string } & (
  | { href: string; onClick?: never }
  | { onClick: () => void; href?: never }
);

export function BackButton({ href, onClick, className }: BackButtonProps) {
  const { dict } = useI18n();
  const classes = cn("-ms-3 mb-2 text-muted-foreground", className);
  const content = (
    <>
      <ArrowLeft className="rtl:rotate-180" />
      {dict.common.back}
    </>
  );

  if (href) {
    return (
      <Button asChild variant="ghost" size="sm" className={classes}>
        <Link href={href}>{content}</Link>
      </Button>
    );
  }

  return (
    <Button variant="ghost" size="sm" className={classes} onClick={onClick}>
      {content}
    </Button>
  );
}
