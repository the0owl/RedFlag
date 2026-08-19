"use client";

import { useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { setUserPro } from "@/lib/admin/actions";

/** A Pro on/off switch that persists via a server action. Superadmin only. */
export function ProToggle({
  userId,
  isPro,
}: {
  userId: string;
  isPro: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Switch
      checked={isPro}
      disabled={pending}
      aria-label="Toggle Pro access"
      onCheckedChange={(next) =>
        startTransition(() => {
          void setUserPro(userId, next);
        })
      }
    />
  );
}
