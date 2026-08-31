"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Stand-in for the upgrade button while self-serve checkout is off
 * (`PRO_CHECKOUT_ENABLED`). It looks like the real one but only announces that
 * Pro is on its way, so nothing hits Stripe and no plan changes.
 *
 * `variant` exists because "Ask for Pro" sits beside it and is the action we
 * actually want taken: the ask stays primary, this one steps back to outline.
 */
export function ProSoonButton({
  label,
  message,
  variant = "default",
}: {
  label: string;
  message: string;
  variant?: "default" | "outline";
}) {
  return (
    <Button type="button" variant={variant} onClick={() => toast(message)}>
      {label}
    </Button>
  );
}
