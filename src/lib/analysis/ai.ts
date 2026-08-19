import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/encryption";
import { envAiConfig } from "@/lib/env";
import type { AnalysisResult, Locale } from "@/lib/types";
import { parseAnalysis } from "./schema";

export interface AiConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

/** Max characters of document text sent to the model (token budget guard). */
const MAX_DOC_CHARS = 24000;

/**
 * Resolve the active AI provider. Admin-panel settings (decrypted) win; the
 * AI_* env vars are a fallback. Returns null when nothing is configured — the
 * engine then uses the canned mock analyzer.
 */
export async function resolveAiConfig(): Promise<AiConfig | null> {
  const settings = await getDb().getAdminSettings();
  if (
    settings?.api_base_url &&
    settings.api_model_name &&
    settings.encrypted_api_key &&
    settings.iv &&
    settings.auth_tag
  ) {
    try {
      const apiKey = decryptSecret({
        ciphertext: settings.encrypted_api_key,
        iv: settings.iv,
        authTag: settings.auth_tag,
      });
      return {
        baseUrl: settings.api_base_url,
        model: settings.api_model_name,
        apiKey,
      };
    } catch {
      // Bad key / missing ENCRYPTION_SECRET_KEY — fall through to env.
    }
  }

  const env = envAiConfig();
  if (env) return { baseUrl: env.baseUrl, model: env.model, apiKey: env.apiKey };
  return null;
}

function buildPrompt(locale: Locale) {
  const language = locale === "ar" ? "Arabic" : "English";
  const system = [
    "You are RedFlag AI, an expert consumer-rights and privacy lawyer.",
    "You analyze Terms of Service / Privacy Policy text and expose clauses that",
    "harm the user: data sharing, forced arbitration, class-action waivers,",
    "auto-renewal/billing traps, unilateral term changes, broad content licenses,",
    "data retention, and liability limitations.",
    "",
    "Respond with ONLY a JSON object (no markdown fences) of this exact shape:",
    "{",
    '  "toxicity_score": <integer 0-100, higher = more hostile to the user>,',
    '  "summary": "<2-3 sentence plain-language verdict>",',
    '  "findings": [',
    '    { "category": "<short label>", "title": "<the trap in one line>",',
    '      "description": "<why it matters to the user>",',
    '      "severity": "low" | "medium" | "high",',
    '      "quote": "<short verbatim excerpt, or omit>" }',
    "  ]",
    "}",
    "",
    `Write every human-readable string (summary, category, title, description) in ${language}.`,
    "Return 0 findings only if the document is genuinely benign. Do not invent quotes.",
  ].join("\n");
  return { system, language };
}

/** Call the OpenAI-compatible chat endpoint and validate the JSON result. */
export async function analyzeWithAi(
  config: AiConfig,
  documentText: string,
  locale: Locale,
): Promise<AnalysisResult> {
  const endpoint = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const { system } = buildPrompt(locale);
  const truncated = documentText.slice(0, MAX_DOC_CHARS);

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `Analyze this document and return the JSON described.\n\n${truncated}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) throw new Error(`ai_failed_${res.status}`);
  const data = await res.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error("ai_empty");
  return parseAnalysis(content);
}
