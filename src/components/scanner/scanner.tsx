"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { LoadingState } from "./loading-state";
import { ResultsView } from "@/components/results/results-view";
import { BackButton } from "@/components/layout/back-button";
import type { AnalysisResult } from "@/lib/types";

type Phase = "idle" | "loading" | "done";

interface Outcome {
  scanId: string;
  baseUrl: string;
  scannedUrl: string;
  result: AnalysisResult;
}

const EXAMPLES = ["tiktok.com", "spotify.com", "amazon.com"];
const MIN_LOADING_MS = 2400;

export function Scanner() {
  const { dict, locale } = useI18n();
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>("idle");
  const [url, setUrl] = useState("");
  const [tosUrl, setTosUrl] = useState("");
  const [tosText, setTosText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Results live in component state, not a route, so the browser's back button
  // would otherwise leave the site. Showing results pushes a same-URL history
  // entry; `pushed` tracks whether that entry is still on the stack.
  const pushed = useRef(false);
  // Carries "also wipe the form" intent through the popstate round-trip, which
  // is how both the back button and "New scan" unwind that pushed entry.
  const pendingClear = useRef(false);

  const canSubmit = Boolean(
    url.trim() || tosUrl.trim() || tosText.trim(),
  );

  /** Return to the form. `clear` distinguishes "New scan" from plain back. */
  const applyLeave = useCallback((clear: boolean) => {
    setPhase("idle");
    setOutcome(null);
    setError(null);
    if (clear) {
      setUrl("");
      setTosUrl("");
      setTosText("");
    }
  }, []);

  useEffect(() => {
    function onPopState() {
      // Only claim the event when the popped entry is the one we pushed —
      // otherwise it is a real route change and belongs to the router.
      if (!pushed.current) return;
      pushed.current = false;
      const clear = pendingClear.current;
      pendingClear.current = false;
      applyLeave(clear);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyLeave]);

  /**
   * Leave the results view. Routes through `history.back()` when we pushed an
   * entry so the on-screen buttons and the browser's own back button share a
   * single code path and never orphan a stack entry.
   */
  function leaveResults(clear: boolean) {
    if (pushed.current) {
      pendingClear.current = clear;
      window.history.back();
      return;
    }
    applyLeave(clear);
  }

  async function analyze() {
    if (!canSubmit) return;
    const effectiveUrl = tosUrl.trim() || url.trim();
    const manual = tosText.trim();

    setError(null);
    setPhase("loading");
    const started =
      typeof performance !== "undefined" ? performance.now() : Date.now();

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: effectiveUrl || undefined,
          manual_text: manual || undefined,
          language: locale,
        }),
      });
      const data = await res.json();

      // Keep the animated loader visible for a beat even on fast responses.
      const elapsed =
        (typeof performance !== "undefined" ? performance.now() : Date.now()) -
        started;
      if (elapsed < MIN_LOADING_MS) {
        await new Promise((r) => setTimeout(r, MIN_LOADING_MS - elapsed));
      }

      if (!res.ok) {
        const code = data?.error as string | undefined;
        const key = code as keyof typeof dict.errors;
        setError(dict.errors[key] ?? dict.errors.scanFailed);
        setPhase("idle");
        return;
      }

      setOutcome({
        scanId: data.scanId,
        baseUrl: data.baseUrl,
        scannedUrl: data.scannedUrl,
        result: data.result,
      });
      setPhase("done");
      // Same-URL entry so back returns to the form instead of exiting the app.
      window.history.pushState({ rfResults: true }, "");
      pushed.current = true;
      router.refresh(); // reflect updated credits in the navbar
    } catch {
      setError(dict.errors.scanFailed);
      setPhase("idle");
    }
  }

  if (phase === "loading") {
    return <LoadingState />;
  }

  if (phase === "done" && outcome) {
    return (
      <div className="px-4 py-10">
        <div className="mx-auto w-full max-w-2xl">
          <BackButton onClick={() => leaveResults(false)} className="mb-4" />
        </div>
        <ResultsView
          result={outcome.result}
          baseUrl={outcome.baseUrl}
          scannedUrl={outcome.scannedUrl}
          scanId={outcome.scanId}
          onNewScan={() => leaveResults(true)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-xl flex-col items-center justify-center px-4 py-16">
      <div className="mb-10 text-center">
        <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
          {dict.hero.badge}
        </div>
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          {dict.hero.title}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-balance text-muted-foreground">
          {dict.hero.subtitle}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          analyze();
        }}
        className="w-full"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-input bg-card p-2 shadow-soft transition focus-within:ring-2 focus-within:ring-ring">
          <Search className="ms-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={dict.hero.placeholder}
            dir="ltr"
            className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
            aria-label={dict.hero.placeholder}
          />
          <Button type="submit" disabled={!canSubmit}>
            {dict.hero.analyze}
          </Button>
        </div>
      </form>

      {error && (
        <p className="mt-3 text-center text-sm text-[hsl(var(--risk-high))]">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
        <span>{dict.hero.examplesLabel}:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setUrl(ex);
              inputRef.current?.focus();
            }}
            className="rounded-full border border-border bg-card px-2.5 py-1 transition hover:bg-accent"
          >
            {ex}
          </button>
        ))}
      </div>

      <div className="mt-8 w-full">
        <Accordion type="single" collapsible>
          <AccordionItem value="manual" className="border-b-0">
            <AccordionTrigger className="justify-center gap-2 text-muted-foreground">
              {dict.hero.manualInput}
            </AccordionTrigger>
            <AccordionContent className="space-y-4 pt-2">
              <p className="text-sm text-muted-foreground">
                {dict.hero.manualInputDesc}
              </p>
              <div className="space-y-2">
                <Label htmlFor="tos-url">{dict.hero.tosUrlLabel}</Label>
                <Input
                  id="tos-url"
                  value={tosUrl}
                  onChange={(e) => setTosUrl(e.target.value)}
                  placeholder={dict.hero.tosUrlPlaceholder}
                  dir="ltr"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tos-text">{dict.hero.tosTextLabel}</Label>
                <Textarea
                  id="tos-text"
                  value={tosText}
                  onChange={(e) => setTosText(e.target.value)}
                  placeholder={dict.hero.tosTextPlaceholder}
                  rows={6}
                />
              </div>
              <Button
                type="button"
                onClick={analyze}
                disabled={!canSubmit}
                className="w-full"
              >
                {dict.hero.analyze}
              </Button>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </div>
  );
}
