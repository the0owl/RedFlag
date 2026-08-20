import type { Dictionary } from "@/i18n";

type SiteErrors = Dictionary["admin"]["sites"]["errors"];

/**
 * Dictionary text for an error code returned by a site-registry action.
 *
 * The `K extends keyof SiteErrors` bound is the point: it makes tsc reject a new
 * action error code that has no translation yet, instead of quietly rendering
 * "undefined" in the UI.
 *
 * Call sites read the action state with `state?.error` rather than `state.error`.
 * `useFormState` hands back `undefined` when the action's response never lands —
 * a stale action id after a redeploy, or a hot reload in dev — and reading
 * through it would blank the whole page instead of just showing nothing.
 */
export function problemText<K extends keyof SiteErrors>(
  errors: SiteErrors,
  code: K | undefined,
): string | null {
  return code ? errors[code] : null;
}
