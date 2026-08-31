"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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
import { QuickTargets } from "./quick-targets";
import { RecentScans, type RecentScan } from "./recent-scans";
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

interface StreamEvent {
  type?: string;
  error?: string;
  scanId?: string;
  baseUrl?: string;
  scannedUrl?: string;
  result?: AnalysisResult;
}

/**
 * Read the analyze endpoint's newline-delimited JSON, handing each complete
 * line to `onEvent` as it arrives. Splitting on newlines (rather than parsing
 * per chunk) is what makes the mid-scan `fallback` line usable: a chunk can
 * carry a partial line, and a slow scan's lines arrive minutes apart.
 */
async function readNdjson(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const flush = (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        onEvent(JSON.parse(line) as StreamEvent);
      } catch {
        // Ignore a malformed line rather than failing the whole scan.
      }
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    flush(decoder.decode(value, { stream: true }));
  }
  flush(decoder.decode());
  // The last line may arrive without a trailing newline.
  flush("\n");
}

export function Scanner({
  recentScans = [],
  proBand = null,
}: {
  /** Fetched on the server by the page so the strip needs no client request. */
  recentScans?: RecentScan[];
  /**
   * Server-rendered Pro strip, slotted between the form and the target grid.
   * Passed in rather than built here because it needs the user row, and the
   * scanner has deliberately never known who is using it. Null for anyone with
   * unlimited access, and skipped outright while a scan is running or its
   * results are up.
   */
  proBand?: ReactNode;
}) {
  const { dict, locale } = useI18n();
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>("idle");
  const [url, setUrl] = useState("");
  const [tosUrl, setTosUrl] = useState("");
  const [tosText, setTosText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);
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
    const manual = tosText.trim();

    /** Keep the loader on screen for at least MIN_LOADING_MS. */
    async function holdLoader(startedAt: number) {
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      const remaining = MIN_LOADING_MS - (now - startedAt);
      if (remaining > 0) {
        await new Promise((r) => setTimeout(r, remaining));
      }
    }

    function showError(code: string | undefined) {
      const key = code as keyof typeof dict.errors;
      setError((code && dict.errors[key]) || dict.errors.scanFailed);
      setPhase("idle");
    }

    setError(null);
    setUsingFallback(false);
    setPhase("loading");
    const started =
      typeof performance !== "undefined" ? performance.now() : Date.now();

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // `tos_url` is sent as its own field, not folded into `url`: it tells the
        // server the user is asserting this page *is* the policy, so discovery
        // fetches it directly instead of trying to re-find it from the homepage.
        body: JSON.stringify({
          url: url.trim() || undefined,
          tos_url: tosUrl.trim() || undefined,
          manual_text: manual || undefined,
          language: locale,
        }),
      });

      // Pre-analysis rejections (auth, invalid body) still answer with a status
      // code and a plain JSON body; everything else streams.
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        await holdLoader(started);
        showError(data?.error as string | undefined);
        return;
      }

      let final: StreamEvent | null = null;
      await readNdjson(res.body, (event) => {
        // Arrives mid-scan: swap the loader for the backup-model animation
        // while the secondary model is still working.
        if (event.type === "fallback") setUsingFallback(true);
        else if (event.type === "result" || event.type === "error") {
          final = event;
        }
      });

      // Keep the animated loader visible for a beat even on fast responses.
      await holdLoader(started);

      const outcomeEvent = final as StreamEvent | null;
      if (!outcomeEvent || outcomeEvent.type === "error") {
        showError(outcomeEvent?.error);
        return;
      }

      setOutcome({
        scanId: outcomeEvent.scanId!,
        baseUrl: outcomeEvent.baseUrl!,
        scannedUrl: outcomeEvent.scannedUrl!,
        result: outcomeEvent.result!,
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
    return <LoadingState fallback={usingFallback} />;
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

  /**
   * Load a domain into the search box without submitting. A stray tap on the
   * target grid must never spend a credit, so this mirrors the example chips:
   * fill, scroll the control into view, focus.
   */
  function pickTarget(domain: string) {
    setUrl(domain);
    setError(null);
    inputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    inputRef.current?.focus();
  }

  return (
    <>
      <section className="bg-grid relative border-b border-border/60">
        <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-16 sm:pt-24">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {dict.hero.badge}
      </p>
      <h1 className="mt-4 text-3xl font-semibold leading-[1.1] tracking-[-0.02em] sm:text-4xl lg:text-5xl">
        {dict.hero.title}
      </h1>
      <p className="mt-4 max-w-[56ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
        {dict.hero.subtitle}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          analyze();
        }}
        className="mt-9 w-full"
      >
        <div className="flex items-center gap-2 rounded-lg border border-input bg-card p-2 transition focus-within:border-ring focus-within:ring-2 focus-within:ring-ring">
          <Search className="ms-2.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={dict.hero.placeholder}
            dir="ltr"
            className="min-w-0 flex-1 bg-transparent px-1 font-mono text-base outline-none placeholder:font-sans placeholder:text-muted-foreground"
            aria-label={dict.hero.placeholder}
          />
          <Button type="submit" disabled={!canSubmit}>
            {dict.hero.analyze}
          </Button>
        </div>
      </form>

      {error && (
        <p className="mt-3 text-sm text-[hsl(var(--risk-high))]">{error}</p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {dict.hero.examplesLabel}
        </span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setUrl(ex);
              inputRef.current?.focus();
            }}
            className="rounded-full border border-border bg-transparent px-2.5 py-1 font-mono text-xs text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {ex}
          </button>
        ))}
      </div>

      <div className="mt-10 w-full border-t border-border pt-2">
        <Accordion type="single" collapsible>
          <AccordionItem value="manual" className="border-b-0">
            <AccordionTrigger className="gap-2 text-sm text-muted-foreground">
              {dict.hero.manualInput}
            </AccordionTrigger>
            <AccordionContent className="space-y-4 pt-2">
              <p className="max-w-[56ch] text-sm text-muted-foreground">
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
                  className="font-mono"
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
                className="w-full sm:w-auto"
              >
                {dict.hero.analyze}
              </Button>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
      </div>
      </section>

      {proBand}

      <QuickTargets
        label={dict.hero.quickLabel}
        title={dict.hero.quickTitle}
        note={dict.hero.quickNote}
        onPick={pickTarget}
      />

      <RecentScans
        items={recentScans}
        title={dict.hero.recentTitle}
        allLabel={dict.hero.recentAll}
        flagsLabel={dict.hero.recentFlags}
      />
    </>
  );
}
