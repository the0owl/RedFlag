// Shared domain types for RedFlag AI.

export type Role = "user" | "superadmin";
export type Locale = "en" | "ar";
export type RiskLevel = "low" | "medium" | "high";

/** Application user (mirrors the `users` table). */
export interface AppUser {
  id: string;
  email: string;
  role: Role;
  scan_credits: number;
  is_pro: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  created_at: string;
}

/** A single detected trap/clause. */
export interface Finding {
  category: string; // e.g. "Data Sharing", "Auto-Renewal", "Liability"
  title: string;
  description: string;
  severity: RiskLevel;
  quote?: string; // the offending clause verbatim, when available
}

/** The full analysis payload stored in `scans.findings_json`. */
export interface AnalysisResult {
  toxicity_score: number; // 0-100 (higher = more toxic)
  summary: string;
  findings: Finding[];
}

/** A completed scan (mirrors the `scans` table). */
export interface Scan {
  id: string;
  user_id: string;
  base_url: string;
  scanned_url: string;
  toxicity_score: number;
  findings_json: AnalysisResult;
  language: Locale;
  created_at: string;
}

/** AI provider settings (mirrors `admin_settings`, minus secrets). */
export interface AdminSettingsPublic {
  api_base_url: string | null;
  api_model_name: string | null;
  has_api_key: boolean;
}

/** Session-facing view of the current user. */
export interface SessionUser extends AppUser {}

/** Map a toxicity score (0-100) to a coarse risk band. */
export function riskLevelFromScore(score: number): RiskLevel {
  if (score >= 67) return "high";
  if (score >= 34) return "medium";
  return "low";
}
