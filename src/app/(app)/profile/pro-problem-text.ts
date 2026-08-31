import type { Dictionary } from "@/i18n";

type ProErrors = Dictionary["pro"]["errors"];

/**
 * Dictionary text for a code returned by `submitProRequest`.
 *
 * Same shape and same reason as `admin/sites/problem-text.ts`: the `K extends
 * keyof ProErrors` bound makes tsc reject a new error code that has no
 * translation, and reading `state?.error` guards against `useFormState` handing
 * back undefined after a redeploy.
 */
export function proProblemText<K extends keyof ProErrors>(
  errors: ProErrors,
  code: K | undefined,
): string | null {
  return code ? errors[code] : null;
}
