import { AsyncLocalStorage } from "node:async_hooks";

/**
 * One-way notification that the AI layer gave up on the primary model and
 * switched to the configured secondary one.
 *
 * The switch is decided deep inside `ai.ts`, several call levels below the API
 * route that has to tell the browser about it (discovery → picker, engine →
 * consensus). Threading a callback through every one of those signatures would
 * touch code that has nothing to do with the fallback, so the sink travels in
 * async context instead: the route wraps the whole scan, `ai.ts` just calls
 * `notifyAiFallback()`.
 *
 * Fires at most once per wrapped scan — a three-pass consensus that falls back
 * on all three passes is still one event as far as the user is concerned.
 * Outside a wrapped scan (unit tests, scripts) it is a silent no-op.
 */
const store = new AsyncLocalStorage<{ notified: boolean; sink: () => void }>();

export function runWithAiFallbackSignal<T>(
  sink: () => void,
  fn: () => Promise<T>,
): Promise<T> {
  return store.run({ notified: false, sink }, fn);
}

export function notifyAiFallback(): void {
  const ctx = store.getStore();
  if (!ctx || ctx.notified) return;
  ctx.notified = true;
  try {
    ctx.sink();
  } catch (err) {
    // The sink writes to a client stream that may already be gone. A dropped
    // notification must never fail the scan itself.
    console.error("[ai] fallback notification failed:", err);
  }
}
