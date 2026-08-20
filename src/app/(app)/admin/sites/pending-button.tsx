"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Submit button tied to its form's pending state. The auth flow has its own
 * full-width variant; these admin forms need an inline one, so this stays local
 * rather than bending that component to serve two layouts.
 */
export function PendingButton({
  label,
  variant = "default",
  size = "default",
}: {
  label: string;
  variant?: "default" | "outline" | "ghost";
  size?: "default" | "sm";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending}>
      {pending && <Loader2 className="animate-spin" />}
      {label}
    </Button>
  );
}
