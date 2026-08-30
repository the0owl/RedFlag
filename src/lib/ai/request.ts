import { notifyAiFallback } from "@/lib/analysis/fallback-signal";

export interface AiConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  /**
   * Optional second model on the same provider, tried when a request with
   * `model` fails. Null / absent = no fallback.
   */
  fallbackModel?: string | null;
}

/**
 * POST one chat-completion request, with the secondary model as a fallback.
 *
 * `validate` turns the model's reply into the caller's result and is part of
 * what can fail: a reply that isn't usable JSON is a failed request, not a
 * result, so it triggers the fallback exactly like an HTTP error or a timeout
 * does. A validator returning a legitimate "no answer" (the picker's null) is
 * not a failure and is returned as-is.
 *
 * When no secondary model is configured this is a plain single attempt and the
 * primary model's error propagates unchanged.
 */
export async function requestChatJson<T>(
  config: AiConfig,
  body: Record<string, unknown>,
  timeoutMs: number,
  errorPrefix: string,
  validate: (content: string | undefined) => T,
): Promise<T> {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const fallback = config.fallbackModel?.trim();
  const models = fallback && fallback !== config.model
    ? [config.model, fallback]
    : [config.model];

  let lastError: unknown;
  for (let i = 0; i < models.length; i++) {
    // Tell the client before the retry, not after: the point of the signal is
    // that the user sees the backup animation while the backup model works.
    if (i > 0) notifyAiFallback();
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({ ...body, model: models[i] }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`${errorPrefix}_${res.status}`);
      const data = await res.json();
      return validate(data?.choices?.[0]?.message?.content);
    } catch (err) {
      lastError = err;
      const next = models[i + 1];
      if (next) {
        console.error(
          `[ai] model ${models[i]} failed (${err instanceof Error ? err.message : String(err)}); falling back to ${next}`,
        );
      }
    }
  }
  throw lastError;
}
