// Shared domain types for ItsFlag AI.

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
  username: string | null;              // as typed; matched case-insensitively
  subscription_status: string | null;   // Stripe's own value, verbatim
  cancel_at_period_end: boolean;
  current_period_end: string | null;    // ISO
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  created_at: string;
  deleted_at: string | null;            // set when the account is closed (soft delete)
}

/** A single detected trap/clause. */
export interface Finding {
  category: string; // a CategoryKey slug, e.g. "data-sharing" (see analysis/categories.ts); legacy rows may hold free text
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
  // Versioning / shared-cache metadata (migration 0002). Nullable: older rows
  // and manual-text scans may lack these.
  canonical_url?: string | null;
  content_hash?: string | null;
  effective_date?: string | null; // normalized YYYY-MM-DD
}

/**
 * An admin-registered site and its Terms-of-Service URL (mirrors the
 * `site_registry` table). `domain` is the registrable domain derived from
 * `site_url`, and is what discovery looks up. `tos_url` is nullable: a site can
 * be registered before its ToS URL is known.
 */
export interface SiteEntry {
  id: string;
  domain: string;
  name: string;
  site_url: string;
  tos_url: string | null;
  created_at: string;
  updated_at: string;
}

/** AI provider settings (mirrors `admin_settings`, minus secrets). */
export interface AdminSettingsPublic {
  api_base_url: string | null;
  api_model_name: string | null;
  api_model_name_secondary: string | null;
  has_api_key: boolean;
  image_api_base_url: string | null;
  image_api_model_name: string | null;
  /** Whether a key is stored. The key itself never reaches the client. */
  has_image_api_key: boolean;
}

/** Session-facing view of the current user. */
export interface SessionUser extends AppUser {}

/** Map a toxicity score (0-100) to a coarse risk band. */
export function riskLevelFromScore(score: number): RiskLevel {
  if (score >= 67) return "high";
  if (score >= 34) return "medium";
  return "low";
}
