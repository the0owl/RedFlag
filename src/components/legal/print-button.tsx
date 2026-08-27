"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Legal pages get saved and filed more often than most. A visible print action
 * beats explaining the browser's menu, and the print stylesheet in globals.css
 * drops the chrome so the output is just the document.
 */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="no-print"
      onClick={() => window.print()}
    >
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );
}
