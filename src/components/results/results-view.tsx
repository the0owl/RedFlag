"use client";

import { toast } from "sonner";
import Link from "next/link";
import { FileText, Link2, RotateCcw } from "lucide-react";
import { ScoreDial } from "./score-dial";
import { FindingCard } from "./finding-card";
import { RiskOverview } from "./risk-overview";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/providers/i18n-provider";
import { interpolate } from "@/i18n";
import { riskLevelFromScore, type AnalysisResult } from "@/lib/types";
import { formatDate, prettyDomain } from "@/lib/utils";
import { APP_URL } from "@/lib/env";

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

  async function share() {
    if (!scanId) return;
    const origin =
      typeof window !== "undefined" ? window.location.origin : APP_URL;
    const url = `${origin}/scan/${scanId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(dict.common.copied);
    } catch {
      toast.error(url);
    }
  }

  const isManual = scannedUrl === "Manual input";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      {/* Header: what was scanned */}
      <div className="flex flex-col items-center gap-1 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          {prettyDomain(baseUrl) || baseUrl}
        </h1>
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <FileText className="h-3.5 w-3.5" />
          {isManual ? (
            <span>{scannedUrl}</span>
          ) : (
            <a
              href={scannedUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="max-w-[22rem] truncate underline-offset-4 hover:underline"
            >
              {scannedUrl}
            </a>
          )}
        </div>
        {createdAt && (
          <p className="text-xs text-muted-foreground">
            {dict.results.analyzedOn} {formatDate(createdAt, locale)}
          </p>
        )}
      </div>

      {/* Score + verdict */}
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-8 shadow-soft">
        <ScoreDial score={result.toxicity_score} />
        <div className="text-center">
          <p
            className="text-sm font-semibold"
            style={{ color: `hsl(var(--risk-${level}))` }}
          >
            {riskLabel}
          </p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            {verdict}
          </p>
        </div>
      </div>

      {/* At-a-glance overview: severity tally + one line per risk */}
      <RiskOverview result={result} dict={dict} />

      {/* Summary */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">
          {dict.results.summary}
        </h2>
        <p className="leading-relaxed text-foreground">{result.summary}</p>
      </div>

      {/* Findings */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-medium text-muted-foreground">
            {dict.results.findings}
          </h2>
          {result.findings.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {interpolate(dict.results.findingsCount, {
                count: result.findings.length,
              })}
            </span>
          )}
        </div>
        {result.findings.length === 0 ? (
          <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {dict.results.noFindings}
          </p>
        ) : (
          result.findings.map((finding, i) => (
            <FindingCard key={i} finding={finding} dict={dict} />
          ))
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        {scanId && (
          <Button variant="outline" onClick={share}>
            <Link2 className="h-4 w-4" />
            {dict.results.share}
          </Button>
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

      <p className="pt-2 text-center text-xs text-muted-foreground">
        {dict.common.poweredBy}
      </p>
    </div>
  );
}
