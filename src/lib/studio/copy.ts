import { resolveAiConfig } from "@/lib/analysis/ai";
import { requestChatJson } from "@/lib/ai/request";
import type { Locale } from "@/lib/types";
import {
  contentItemSchema,
  type ContentItem,
  type Fact,
  type Platform,
  type TemplateId,
} from "./pack";
import { validateGrounding } from "./validate";
import { buildCopySystem, buildCopyUser } from "./prompts/copy";
import type { Cut } from "./render/tokens";

const COPY_TIMEOUT_MS = 90_000;

export interface DraftTarget {
  platform: Platform;
  template: TemplateId;
  cut: Cut;
  slideCount: number;
}

export interface DraftRequest {
  brief: string;
  locale: Locale;
  facts: Fact[];
  targets: DraftTarget[];
}

/**
 * Draft copy for every target in one request, then hand the reply to
 * `parseDraft`. Because the validator runs inside the request's `validate`
 * callback, an ungrounded draft counts as a failed request and the configured
 * fallback model gets one shot at it — which is the one auto-retry the spec
 * allows. A second failure surfaces to the caller.
 */
export async function draftItems(req: DraftRequest): Promise<ContentItem[]> {
  const config = await resolveAiConfig();
  if (!config) throw new Error("copy_no_provider");
  return requestChatJson(
    config,
    {
      messages: [
        { role: "system", content: buildCopySystem(req) },
        { role: "user", content: buildCopyUser(req) },
      ],
      temperature: 0.4,
      response_format: { type: "json_object" },
    },
    COPY_TIMEOUT_MS,
    "copy_http",
    (content) => parseDraft(content, req),
  );
}

/** Reply → validated items. Pure, so the whole risky path is unit-testable. */
export function parseDraft(
  content: string | undefined,
  req: DraftRequest,
): ContentItem[] {
  if (!content?.trim()) throw new Error("copy_empty");
  const parsed = JSON.parse(stripFence(content));
  const raw = Array.isArray(parsed?.items) ? parsed.items : null;
  if (!raw) throw new Error("copy_no_items");
  if (raw.length !== req.targets.length) {
    throw new Error(
      `copy_item_count: got ${raw.length}, expected ${req.targets.length}`,
    );
  }

  return raw.map((entry: Record<string, unknown>, i: number) => {
    const target = req.targets[i];
    const slides = Array.isArray(entry?.slides) ? entry.slides : [];
    if (slides.length !== target.slideCount) {
      throw new Error(
        `copy_slide_count: target ${i + 1} got ${slides.length}, expected ${target.slideCount}`,
      );
    }

    const item = contentItemSchema.parse({
      platform: target.platform,
      template: target.template,
      cut: target.cut,
      caption: String(entry?.caption ?? "").trim(),
      // A malformed tag is the model's slip, not a reason to lose the draft.
      hashtags: (Array.isArray(entry?.hashtags) ? entry.hashtags : []).filter(
        (t: unknown) => typeof t === "string" && /^#[\p{L}\p{N}_]+$/u.test(t),
      ),
      altText: String(entry?.altText ?? "").trim(),
      body: typeof entry?.body === "string" ? entry.body : undefined,
      plate: null,
      slides: slides.map((s: Record<string, unknown>, index: number) => ({
        index, // renumbered: the model's own indexes are advisory
        kicker: typeof s?.kicker === "string" ? s.kicker : undefined,
        headline: String(s?.headline ?? "").trim(),
        body: typeof s?.body === "string" ? s.body : undefined,
        quote: typeof s?.quote === "string" ? s.quote : undefined,
        score: typeof s?.score === "number" ? Math.round(s.score) : undefined,
        compare: Array.isArray(s?.compare) && s.compare.length === 2
          ? s.compare.map((c: Record<string, unknown>) => ({
              label: String(c?.label ?? "").trim(),
              score: Math.round(Number(c?.score ?? 0)),
            }))
          : undefined,
        accent: typeof s?.accent === "string" ? s.accent : undefined,
        factIds: Array.isArray(s?.factIds)
          ? s.factIds.filter((f: unknown) => typeof f === "string")
          : [],
      })),
    });

    const prose = [
      item.caption,
      item.body ?? "",
      ...item.slides.flatMap((s) => [s.headline, s.body ?? "", s.quote ?? ""]),
    ].join("\n");
    const ungrounded = validateGrounding(prose, req.facts);
    if (ungrounded.length > 0) {
      throw new Error(`copy_ungrounded: ${ungrounded[0].message}`);
    }
    return item;
  });
}

/** Some models fence JSON even when asked not to. */
function stripFence(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  return (fenced ? fenced[1] : text).trim();
}
