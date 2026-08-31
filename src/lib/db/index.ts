import type {
  AppUser,
  Scan,
  AnalysisResult,
  Locale,
  SiteEntry,
  ProRequest,
  ProRequestStatus,
} from "@/lib/types";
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
  /** Optional fallback model, used when the primary model's request fails. */
  api_model_name_secondary: string | null;
  encrypted_api_key: string | null;
  iv: string | null;
  auth_tag: string | null;
  // Image provider — a separate service, same encryption scheme.
  image_api_base_url: string | null;
  image_api_model_name: string | null;
  image_encrypted_api_key: string | null;
  image_iv: string | null;
  image_auth_tag: string | null;
}

/**
 * Image provider settings. A separate input type — and a separate save method —
 * so writing one provider can never clear the other.
 */
export interface ImageSettingsInput {
  image_api_base_url: string;
  image_api_model_name: string;
  image_encrypted_api_key?: string;
  image_iv?: string;
  image_auth_tag?: string;
}

export interface AdminSettingsInput {
  api_base_url: string;
  api_model_name: string;
  /** Empty string clears the stored fallback. */
  api_model_name_secondary: string;
  // Encryption fields are provided only when the key is being rotated.
  encrypted_api_key?: string;
  iv?: string;
  auth_tag?: string;
}

/**
 * A site registry row on the way in. `domain` is derived from `site_url` by the
 * caller (see normalizeSiteEntry in @/lib/admin/site-entry), not typed by an
 * admin, so the stored key always matches what discovery looks up.
 */
export interface SiteEntryInput {
  domain: string;
  name: string;
  site_url: string;
  tos_url: string | null;
}

/** Outcome of a bulk import: how many rows were new vs. overwritten. */
export interface UpsertSummary {
  added: number;
  updated: number;
}

/** A slice of the site registry to read: filter plus zero-based offset. */
export interface SitePageQuery {
  /** Case-insensitive substring matched against domain and name. */
  query?: string;
  offset: number;
  limit: number;
}

/** One page of registry rows plus the total number of matches. */
export interface SitePage {
  entries: SiteEntry[];
  total: number;
}

/** Registry-wide totals behind the coverage stat cards. */
export interface SiteEntryCounts {
  total: number;
  /** Rows with a non-empty tos_url. */
  withTos: number;
}

/**
 * A Pro application on the way in. The answers arrive already validated and
 * normalized by `validateProRequest`; `status`, `created_at` and the decision
 * columns are the database's business.
 */
export interface ProRequestInput {
  user_id: string;
  full_name: string;
  applicant_kind: string;
  profile_url: string | null;
  found_us_on: string;
  audience_size: string | null;
  country: string | null;
  intended_use: string | null;
  pitch: string | null;
}

/**
 * The superadmin's verdict. The grant window is set only when accepting; a
 * refusal carries status + decided_by and nothing else.
 */
export interface ProRequestDecision {
  status: ProRequestStatus;
  decided_by: string;
  grant_starts_at?: string | null;
  grant_ends_at?: string | null;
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
  ensureUser(input: {
    id: string;
    email: string;
    username?: string | null;
  }): Promise<AppUser>;
  /** Case-insensitive username lookup. Server-only; used to resolve sign-in. */
  getUserByUsername(username: string): Promise<AppUser | null>;
  /** Claim a username. "taken" is a domain outcome, not an exception. */
  setUsername(
    id: string,
    username: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }>;
  /** Remove a user row (mock mode; live uses the auth admin cascade). */
  deleteUser(id: string): Promise<void>;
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
  saveImageSettings(input: ImageSettingsInput): Promise<void>;

  /** Every registered site, ordered by domain — it's a lookup table to scan. */
  listSiteEntries(): Promise<SiteEntry[]>;
  /**
   * One page of the registry, ordered by domain, optionally filtered by a
   * name/domain substring. `total` is the number of *matching* rows, counted in
   * the database — not the length of `entries`.
   */
  listSiteEntryPage(opts: SitePageQuery): Promise<SitePage>;
  /**
   * Exact registry totals for the coverage stats. Counted in the database so
   * they stay correct past any single-response row cap.
   */
  countSiteEntries(): Promise<SiteEntryCounts>;
  /** Every registered domain and nothing else, read past the row cap. */
  listSiteDomains(): Promise<string[]>;
  /** Registry hit for a registrable domain, or null. On the scan hot path. */
  findSiteEntryByDomain(domain: string): Promise<SiteEntry | null>;
  /** Insert or overwrite the row for `input.domain`. */
  upsertSiteEntry(input: SiteEntryInput): Promise<SiteEntry>;
  deleteSiteEntry(id: string): Promise<void>;
  /** Bulk form of upsertSiteEntry, for CSV import. */
  upsertSiteEntries(inputs: SiteEntryInput[]): Promise<UpsertSummary>;

  /**
   * Insert an application. Throws with `code === "23505"` when the user already
   * has a pending one — the partial unique index, not a read-then-write check,
   * is what makes that true under a double-click.
   */
  createProRequest(input: ProRequestInput): Promise<ProRequest>;
  /** The user's most recent application, whatever its status. Drives the plan card. */
  getLatestProRequest(userId: string): Promise<ProRequest | null>;
  getProRequestById(id: string): Promise<ProRequest | null>;
  /** Newest first, like every other list method. Omit `status` for all rows. */
  listProRequests(status?: ProRequestStatus): Promise<ProRequest[]>;
  countPendingProRequests(): Promise<number>;
  /** Record a verdict. Returns null if the id does not exist. */
  decideProRequest(
    id: string,
    patch: ProRequestDecision,
  ): Promise<ProRequest | null>;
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
