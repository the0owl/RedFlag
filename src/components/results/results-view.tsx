"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { FileText, ImageDown, Link2, RotateCcw, Share2 } from "lucide-react";
import { ScoreDial } from "./score-dial";
import { FindingCard } from "./finding-card";
import { RiskOverview } from "./risk-overview";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { riskLevelFromScore, type AnalysisResult } from "@/lib/types";
import { formatDate, prettyDomain } from "@/lib/utils";
import { APP_URL } from "@/lib/env";
import {
  scanImageFilename,
  scanImageUrl,
  scanShareUrl,
  socialShareLinks,
  type SocialKey,
} from "@/lib/share";

export function ResultsView({
  result,
  baseUrl,
  scannedUrl,
  createdAt,
  scanId,
  onNewScan,
}: {
  result: AnalysisResult;
  baseUrl: string;
  scannedUrl: string;
  createdAt?: string;
  scanId?: string;
  onNewScan?: () => void;
}) {
  const { dict, locale } = useI18n();
  const level = riskLevelFromScore(result.toxicity_score);
  const riskLabel = {
    low: dict.results.riskLow,
    medium: dict.results.riskMedium,
    high: dict.results.riskHigh,
  }[level];
  const verdict = {
    low: dict.results.verdictLow,
    medium: dict.results.verdictMedium,
    high: dict.results.verdictHigh,
  }[level];

  const domain = prettyDomain(baseUrl) || baseUrl;
  const shareText = interpolate(dict.results.shareText, {
    domain,
    score: result.toxicity_score,
  });

  // window.location is absent during SSR, and navigator.share exists only on
  // some (mostly mobile) browsers — resolve both after mount so the menu
  // reflects the real client without risking a hydration mismatch.
  const [origin, setOrigin] = useState(APP_URL);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function",
    );
  }, []);

  const shareUrl = scanId ? scanShareUrl(origin, scanId) : "";
  const imageUrl = scanId ? scanImageUrl(origin, scanId) : "";
  const socials = socialShareLinks(shareUrl, shareText);
  const socialLabel: Record<SocialKey, string> = {
    x: dict.results.shareOnX,
    whatsapp: dict.results.shareOnWhatsApp,
    linkedin: dict.results.shareOnLinkedIn,
  };

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(dict.common.copied);
    } catch {
      toast.error(shareUrl);
    }
  }

  async function nativeShare() {
    if (!shareUrl) return;
    try {
      await navigator.share({
        title: dict.common.appName,
        text: shareText,
        url: shareUrl,
      });
    } catch {
      // The user dismissed the share sheet, or it failed — nothing to do.
    }
  }

  /**
   * Download the generated card, or hand it to the OS share sheet on the
   * mobile browsers that accept files. The PNG is rendered server-side, so the
   * only work here is fetching it into a blob and choosing a destination.
   */
  async function saveImage() {
    if (!imageUrl || savingImage) return;
    setSavingImage(true);
    const dismiss = toast.loading(dict.results.savingImage);
    try {
      const res = await fetch(imageUrl);
      if (!res.ok) throw new Error(`image route returned ${res.status}`);
      const blob = await res.blob();
      const filename = scanImageFilename(domain, result.toxicity_score);
      const file = new File([blob], filename, { type: "image/png" });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ files: [file], text: shareText });
      } else {
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(href);
      }
      toast.dismiss(dismiss);
    } catch (err) {
      toast.dismiss(dismiss);
      // An aborted share sheet is a user decision, not a failure.
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        toast.error(dict.results.saveImageFailed);
      }
    } finally {
      setSavingImage(false);
    }
  }

  const isManual = scannedUrl === "Manual input";

  return (
    <div className="mx-auto w-full max-w-2xl">
      {/*
       * The report reads top to bottom as one sheet: the score is the hero and
       * owns the only enclosed region, then prose, then the tally, then the
       * evidence cards. Regions are separated by hairline rules and rhythm
       * rather than by five identical boxes.
       */}

      {/* 1. Hero: the score, the verdict, and what was scanned. Severity rides
          the leading edge as a 2px rule, the same cue the finding cards use, so
          the whole report's risk level reads before a word of it. */}
      <section
        className="overflow-hidden rounded-lg border border-border border-s-2 bg-card"
        style={{ borderInlineStartColor: `hsl(var(--risk-${level}))` }}
      >
        <div className="flex flex-col items-center gap-6 p-6 text-center sm:flex-row sm:items-center sm:gap-8 sm:p-8 sm:text-start">
          <ScoreDial score={result.toxicity_score} className="shrink-0" />
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {dict.results.toxicityScore}
            </p>
            <h1
              className="mt-2 text-2xl font-semibold tracking-[-0.02em]"
              style={{ color: `hsl(var(--risk-${level}))` }}
            >
              {riskLabel}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {verdict}
            </p>
            <p className="mt-4 truncate font-mono text-sm text-foreground">
              {domain}
            </p>
          </div>
        </div>

        {/* Provenance: the exact document and when it was read */}
        <div className="flex flex-col gap-1.5 border-t border-border px-6 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span className="flex min-w-0 items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 shrink-0" />
            {isManual ? (
              <span className="truncate">{scannedUrl}</span>
            ) : (
              <a
                href={scannedUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="max-w-[22rem] truncate font-mono underline-offset-4 hover:underline"
              >
                {scannedUrl}
              </a>
            )}
          </span>
          {createdAt && (
            <span className="font-mono">
              {dict.results.analyzedOn} {formatDate(createdAt, locale)}
            </span>
          )}
        </div>
      </section>

      {/* 2. Summary, as prose at a comfortable measure */}
      <section className="mt-10 border-t border-border pt-6">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {dict.results.summary}
        </h2>
        <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-foreground">
          {result.summary}
        </p>
      </section>

      {/* 3. At a glance: severity tally + one ruled line per risk */}
      <RiskOverview result={result} dict={dict} />

      {/* 4. Findings: the one place a card is still the right container */}
      <section className="mt-10 border-t border-border pt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {dict.results.findings}
          </h2>
          {result.findings.length > 0 && (
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {interpolate(dict.results.findingsCount, {
                count: result.findings.length,
              })}
            </span>
          )}
        </div>
        {result.findings.length === 0 ? (
          <p className="mt-4 rounded-lg bg-secondary p-6 text-center text-sm text-muted-foreground">
            {dict.results.noFindings}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {result.findings.map((finding, i) => (
              <FindingCard key={i} finding={finding} dict={dict} />
            ))}
          </div>
        )}
      </section>

      {/* 5. Actions, on a rule rather than in a fifth card */}
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3 border-t border-border pt-6">
        {scanId && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Share2 className="h-4 w-4" />
                {dict.results.share}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="min-w-[13rem]">
              <DropdownMenuItem onSelect={() => void copyLink()}>
                <Link2 className="h-4 w-4" />
                {dict.results.copyLink}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={savingImage}
                onSelect={() => void saveImage()}
              >
                <ImageDown className="h-4 w-4" />
                {dict.results.saveImage}
              </DropdownMenuItem>
              {canNativeShare && (
                <DropdownMenuItem onSelect={() => void nativeShare()}>
                  <Share2 className="h-4 w-4" />
                  {dict.results.shareVia}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {socials.map((s) => (
                <DropdownMenuItem key={s.key} asChild>
                  <a href={s.href} target="_blank" rel="noreferrer noopener">
                    <SocialIcon target={s.key} />
                    {socialLabel[s.key]}
                  </a>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {onNewScan ? (
          <Button variant="ghost" onClick={onNewScan}>
            <RotateCcw className="h-4 w-4" />
            {dict.results.newScan}
          </Button>
        ) : (
          <Button variant="ghost" asChild>
            <Link href="/">
              <RotateCcw className="h-4 w-4" />
              {dict.results.newScan}
            </Link>
          </Button>
        )}
      </div>

      <p className="mt-6 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {dict.common.poweredBy}
      </p>
    </div>
  );
}

/**
 * Brand glyphs for the share menu. lucide dropped brand logos, so these are
 * inline paths. The menu item's CSS sizes and colours any nested `svg`, so no
 * per-icon className is needed.
 */
function SocialIcon({ target }: { target: SocialKey }) {
  switch (target) {
    case "x":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "whatsapp":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.9-4.45 9.9-9.91a9.87 9.87 0 0 0-2.9-7.01A9.87 9.87 0 0 0 12.04 2zm5.8 14.16c-.24.68-1.42 1.31-1.96 1.35-.5.05-.5.41-3.16-.66-2.66-1.07-4.35-3.77-4.48-3.95-.13-.18-1.08-1.43-1.08-2.73s.68-1.94.92-2.2c.24-.27.53-.34.7-.34.18 0 .35 0 .5.01.16.01.38-.06.59.45.24.58.81 2 .88 2.15.07.15.12.32.02.5-.09.18-.14.29-.28.45-.14.16-.29.36-.42.48-.14.14-.28.29-.12.57.16.27.72 1.18 1.54 1.91 1.06.95 1.96 1.24 2.23 1.38.27.14.43.12.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.22.6-.13.25.09 1.57.74 1.84.87.27.14.45.2.51.32.06.11.06.66-.18 1.34z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z" />
        </svg>
      );
  }
}
