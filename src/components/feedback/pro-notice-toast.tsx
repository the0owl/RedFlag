"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { acknowledgeProNotice } from "@/lib/pro/actions";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { formatDate } from "@/lib/utils";

/**
 * Announces an accepted Pro application exactly once.
 *
 * The "once" is enforced on the server: `acknowledgeProNotice` clears
 * `pro_notice_pending`, so the layout stops rendering this component on the next
 * request. The ref only stops a double fire within one mount (React strict mode
 * runs effects twice in development).
 */
export function ProNoticeToast({ until }: { until: string | null }) {
  const { dict, locale } = useI18n();
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    const date = until ? formatDate(until, locale) : "";
    toast.success(interpolate(dict.pro.accepted, { date }));
    // Fire-and-forget: if the clear fails the user simply sees the toast again,
    // which is a better failure than swallowing the news.
    void acknowledgeProNotice();
  }, [until, dict, locale]);

  return null;
}
