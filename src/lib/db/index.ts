import type { AppUser, Scan, AnalysisResult, Locale } from "@/lib/types";
import { isSupabaseConfigured, hasServiceRole } from "@/lib/env";
import { getMockDb } from "./mock";
import { SupabaseDatabase } from "./supabase";

export interface NewScanInput {
  user_id: string;
  base_url: string;
  scanned_url: string;
  toxicity_score: number;
  findings_json: AnalysisResult;
  language: Locale;
  // Versioning / shared-cache metadata (migration 0002); optional.
  canonical_url?: string | null;
  content_hash?: string | null;
  effective_date?: string | null;
}

/** Full admin_settings row, including secrets — server only. */
export interface AdminSettingsRow {
  api_base_url: string | null;
  api_model_name: string | null;
  encrypted_api_key: string | null;
  iv: string | null;
  auth_tag: string | null;
}

export interface AdminSettingsInput {
  api_base_url: string;
  api_model_name: string;
  // Encryption fields are provided only when the key is being rotated.
  encrypted_api_key?: string;
  iv?: string;
  auth_tag?: string;
}

/**
 * Storage contract shared by the mock (in-memory) and Supabase backends.
 * All calls run server-side; authorization is enforced by the callers.
 */
export interface Database {
  getUserById(id: string): Promise<AppUser | null>;
  getUserByEmail(email: string): Promise<AppUser | null>;
  getUserByStripeCustomerId(customerId: string): Promise<AppUser | null>;
  /** Ensure a `users` row exists for an authenticated identity. */
  ensureUser(input: { id: string; email: string }): Promise<AppUser>;
  updateUser(id: string, patch: Partial<AppUser>): Promise<AppUser | null>;
  /** Decrement scan_credits by 1 (floored at 0). Returns the updated user. */
  decrementCredits(id: string): Promise<AppUser | null>;
  listUsers(): Promise<AppUser[]>;

  createScan(input: NewScanInput): Promise<Scan>;
  getScanById(id: string): Promise<Scan | null>;
  /** Latest cached analysis for a canonical URL + language, shared across users. */
  findCachedAnalysis(
    canonicalUrl: string,
    language: Locale,
  ): Promise<Scan | null>;
  listScansByUser(userId: string): Promise<Scan[]>;
  listAllScans(): Promise<Scan[]>;

  getAdminSettings(): Promise<AdminSettingsRow | null>;
  saveAdminSettings(input: AdminSettingsInput): Promise<void>;
}

let cached: Database | null = null;

/** Return the active database backend, chosen once per process. */
export function getDb(): Database {
  if (cached) return cached;
  cached =
    isSupabaseConfigured() && hasServiceRole()
      ? new SupabaseDatabase()
      : getMockDb();
  return cached;
}

/** True when running against the in-memory mock database. */
export function usingMockDb(): boolean {
  return !(isSupabaseConfigured() && hasServiceRole());
}
