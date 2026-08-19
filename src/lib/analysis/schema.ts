import { z } from "zod";
import type { AnalysisResult } from "@/lib/types";
import { normalizeCategory } from "./categories";

export const findingSchema = z.object({
  // The model is asked for one of our category keys, but we normalize loose
  // labels too so a stray value maps to a real key (or "other") rather than
  // breaking consensus grouping.
  category: z.string().min(1).max(120).transform(normalizeCategory),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(1200),
  severity: z.enum(["low", "medium", "high"]),
  quote: z.string().max(1200).optional().nullable(),
});

export const analysisSchema = z.object({
  toxicity_score: z.number().min(0).max(100),
  summary: z.string().min(1).max(2000),
  findings: z.array(findingSchema).max(20),
});

/** Parse a model response (raw JSON or fenced) into a validated AnalysisResult. */
export function parseAnalysis(content: string): AnalysisResult {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const json = JSON.parse(cleaned);
  const parsed = analysisSchema.parse(json);
  return {
    toxicity_score: Math.round(parsed.toxicity_score),
    summary: parsed.summary,
    findings: parsed.findings.map((f) => ({
      category: f.category,
      title: f.title,
      description: f.description,
      severity: f.severity,
      quote: f.quote ?? undefined,
    })),
  };
}
