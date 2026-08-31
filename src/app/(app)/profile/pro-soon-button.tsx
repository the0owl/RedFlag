"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Stand-in for the upgrade button while self-serve checkout is off
 * (`PRO_CHECKOUT_ENABLED`). It looks like the real one but only announces that
 * Pro is on its way, so nothing hits Stripe and no plan changes.
 */
export function ProSoonButton({
  label,
  message,
}: {
  label: string;
  message: string;
}) {
  return (
    <Button type="button" onClick={() => toast(message)}>
      {label}
    </Button>
  );
}
