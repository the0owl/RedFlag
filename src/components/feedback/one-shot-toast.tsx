"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";

/**
 * Fires a single toast on mount. Used to surface the result of a
 * server-action redirect (e.g. ?upgraded=1, ?saved=1) exactly once.
 */
export function OneShotToast({
  message,
  type = "success",
}: {
  message: string;
  type?: "success" | "error" | "info";
}) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    if (type === "error") toast.error(message);
    else if (type === "info") toast(message);
    else toast.success(message);
  }, [message, type]);
  return null;
}
