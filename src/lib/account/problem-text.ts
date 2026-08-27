import type { Dictionary } from "@/i18n";

type ProfileErrors = Dictionary["profile"]["errors"];

/**
 * Dictionary text for a profile action error code. The `K extends keyof
 * ProfileErrors` bound makes tsc reject a new action code with no translation
 * instead of rendering "undefined". Read state with `state?.error` — useFormState
 * hands back undefined when an action response never lands.
 */
export function problemText<K extends keyof ProfileErrors>(
  errors: ProfileErrors,
  code: K | undefined,
): string | null {
  return code ? errors[code] : null;
}
