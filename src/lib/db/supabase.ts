import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { defaultsForEmail } from "@/lib/auth/roles";
import type {
  AppUser,
  Scan,
  Locale,
  SiteEntry,
  ProRequest,
  ProRequestStatus,
} from "@/lib/types";
import type {
  Database,
  NewScanInput,
  AdminSettingsRow,
  AdminSettingsInput,
  ImageSettingsInput,
  SiteEntryInput,
  SiteEntryCounts,
  SitePage,
  SitePageQuery,
  UpsertSummary,
  ProRequestInput,
  ProRequestDecision,
} from "./index";

const SETTINGS_ID = "default";

/** Postgres caps bound parameters, so bulk imports go up in slices. */
const BULK_CHUNK = 500;

/**
 * PostgREST caps how many rows one response may carry (1000 by default), and it
 * truncates silently. Reads that must cover the whole table page through it with
 * an explicit range instead of trusting a bare select.
 */
const READ_PAGE = 1000;

/**
 * Make an admin's filter text safe inside a PostgREST `or()` expression, where
 * commas and parentheses are syntax and a backslash or quote can break out of a
 * value. `%` and `_` survive, so an admin can still use them as wildcards.
 */
function escapeFilter(query: string): string {
  return query.trim().replace(/[,()\\"']/g, "");
}

function rowToUser(row: any): AppUser {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    scan_credits: row.scan_credits,
    is_pro: row.is_pro,
    username: row.username ?? null,
    subscription_status: row.subscription_status ?? null,
    cancel_at_period_end: row.cancel_at_period_end ?? false,
    current_period_end: row.current_period_end ?? null,
    stripe_customer_id: row.stripe_customer_id ?? null,
    stripe_subscription_id: row.stripe_subscription_id ?? null,
    created_at: row.created_at,
    deleted_at: row.deleted_at ?? null,
    pro_granted_at: row.pro_granted_at ?? null,
    pro_grant_ends_at: row.pro_grant_ends_at ?? null,
    pro_notice_pending: row.pro_notice_pending ?? false,
  };
}

function rowToScan(row: any): Scan {
  return {
    id: row.id,
    user_id: row.user_id,
    base_url: row.base_url,
    scanned_url: row.scanned_url,
    toxicity_score: row.toxicity_score,
    findings_json: row.findings_json,
    language: row.language,
    created_at: row.created_at,
    canonical_url: row.canonical_url ?? null,
    content_hash: row.content_hash ?? null,
    effective_date: row.effective_date ?? null,
  };
}

function rowToSiteEntry(row: any): SiteEntry {
  return {
    id: row.id,
    domain: row.domain,
    name: row.name,
    site_url: row.site_url,
    tos_url: row.tos_url ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function rowToProRequest(row: any): ProRequest {
  return {
    id: row.id,
    user_id: row.user_id,
    status: row.status,
    full_name: row.full_name,
    applicant_kind: row.applicant_kind,
    profile_url: row.profile_url ?? null,
    found_us_on: row.found_us_on,
    audience_size: row.audience_size ?? null,
    country: row.country ?? null,
    intended_use: row.intended_use ?? null,
    pitch: row.pitch ?? null,
    created_at: row.created_at,
    decided_at: row.decided_at ?? null,
    decided_by: row.decided_by ?? null,
    grant_starts_at: row.grant_starts_at ?? null,
    grant_ends_at: row.grant_ends_at ?? null,
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export class SupabaseDatabase implements Database {
  private client: SupabaseClient;

  constructor() {
    this.client = createSupabaseAdminClient();
  }

  async getUserById(id: string): Promise<AppUser | null> {
    const { data } = await this.client
      .from("users")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data ? rowToUser(data) : null;
  }

  async getUserByEmail(email: string): Promise<AppUser | null> {
    const { data } = await this.client
      .from("users")
      .select("*")
      .eq("email", email.trim().toLowerCase())
      .maybeSingle();
    return data ? rowToUser(data) : null;
  }

  async getUserByStripeCustomerId(
    customerId: string,
  ): Promise<AppUser | null> {
    const { data } = await this.client
      .from("users")
      .select("*")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    return data ? rowToUser(data) : null;
  }

  async ensureUser(input: {
    id: string;
    email: string;
    username?: string | null;
  }): Promise<AppUser> {
    const existing = await this.getUserById(input.id);
    if (existing) return existing;

    const email = input.email.trim().toLowerCase();
    const defaults = defaultsForEmail(email);
    const base = { id: input.id, email, ...defaults };
    const withName = input.username ? { ...base, username: input.username } : base;

    let { data, error } = await this.client
      .from("users")
      .upsert(withName, { onConflict: "id", ignoreDuplicates: false })
      .select("*")
      .single();

    // 23505 = unique_violation on username_lower. An account is worth more than
    // the name on it: retry without the username rather than leave a confirmed
    // auth user with no application row.
    if (error && (error as { code?: string }).code === "23505" && input.username) {
      ({ data, error } = await this.client
        .from("users")
        .upsert(base, { onConflict: "id", ignoreDuplicates: false })
        .select("*")
        .single());
    }
    if (error) throw error;
    return rowToUser(data);
  }

  async updateUser(
    id: string,
    patch: Partial<AppUser>,
  ): Promise<AppUser | null> {
    // Surface the error instead of swallowing it: a rejected write must be
    // distinguishable from a missing row. In the webhook a throw returns
    // non-2xx and Stripe retries, where a silent null would lose the update.
    const { data, error } = await this.client
      .from("users")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? rowToUser(data) : null;
  }

  async getUserByUsername(username: string): Promise<AppUser | null> {
    const { data } = await this.client
      .from("users")
      .select("*")
      .eq("username_lower", username.trim().toLowerCase())
      .maybeSingle();
    return data ? rowToUser(data) : null;
  }

  async setUsername(
    id: string,
    username: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }> {
    const { data, error } = await this.client
      .from("users")
      .update({ username })
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      if ((error as { code?: string }).code === "23505") {
        return { ok: false, reason: "taken" };
      }
      throw error;
    }
    return { ok: true, user: rowToUser(data) };
  }

  async deleteUser(id: string): Promise<void> {
    const { error } = await this.client.from("users").delete().eq("id", id);
    if (error) throw error;
  }

  async decrementCredits(id: string): Promise<AppUser | null> {
    const current = await this.getUserById(id);
    if (!current) return null;
    return this.updateUser(id, {
      scan_credits: Math.max(0, current.scan_credits - 1),
    });
  }

  async listUsers(): Promise<AppUser[]> {
    const { data } = await this.client
      .from("users")
      .select("*")
      .order("created_at", { ascending: false });
    return (data ?? []).map(rowToUser);
  }

  async createScan(input: NewScanInput): Promise<Scan> {
    const { data, error } = await this.client
      .from("scans")
      .insert(input)
      .select("*")
      .single();
    if (error) throw error;
    return rowToScan(data);
  }

  async getScanById(id: string): Promise<Scan | null> {
    const { data } = await this.client
      .from("scans")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data ? rowToScan(data) : null;
  }

  async findCachedAnalysis(
    canonicalUrl: string,
    language: Locale,
  ): Promise<Scan | null> {
    const { data } = await this.client
      .from("scans")
      .select("*")
      .eq("canonical_url", canonicalUrl)
      .eq("language", language)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? rowToScan(data) : null;
  }

  async listScansByUser(userId: string): Promise<Scan[]> {
    const { data } = await this.client
      .from("scans")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    return (data ?? []).map(rowToScan);
  }

  async listAllScans(): Promise<Scan[]> {
    const { data } = await this.client
      .from("scans")
      .select("*")
      .order("created_at", { ascending: false });
    return (data ?? []).map(rowToScan);
  }

  async getAdminSettings(): Promise<AdminSettingsRow | null> {
    const { data } = await this.client
      .from("admin_settings")
      .select("*")
      .eq("id", SETTINGS_ID)
      .maybeSingle();
    if (!data) return null;
    return {
      api_base_url: data.api_base_url ?? null,
      api_model_name: data.api_model_name ?? null,
      api_model_name_secondary: data.api_model_name_secondary ?? null,
      encrypted_api_key: data.encrypted_api_key ?? null,
      iv: data.iv ?? null,
      auth_tag: data.auth_tag ?? null,
      image_api_base_url: data.image_api_base_url ?? null,
      image_api_model_name: data.image_api_model_name ?? null,
      image_encrypted_api_key: data.image_encrypted_api_key ?? null,
      image_iv: data.image_iv ?? null,
      image_auth_tag: data.image_auth_tag ?? null,
    };
  }

  async saveAdminSettings(input: AdminSettingsInput): Promise<void> {
    const patch: Record<string, unknown> = {
      id: SETTINGS_ID,
      api_base_url: input.api_base_url,
      api_model_name: input.api_model_name,
      api_model_name_secondary: input.api_model_name_secondary || null,
    };
    // Only overwrite the key columns when a new key is supplied.
    if (input.encrypted_api_key !== undefined) {
      patch.encrypted_api_key = input.encrypted_api_key;
      patch.iv = input.iv;
      patch.auth_tag = input.auth_tag;
    }
    const { error } = await this.client
      .from("admin_settings")
      .upsert(patch, { onConflict: "id" });
    if (error) throw error;
  }

  async saveImageSettings(input: ImageSettingsInput): Promise<void> {
    const patch: Record<string, unknown> = {
      id: SETTINGS_ID,
      image_api_base_url: input.image_api_base_url,
      image_api_model_name: input.image_api_model_name,
    };
    // Only rotate the stored key when a new one was supplied.
    if (input.image_encrypted_api_key !== undefined) {
      patch.image_encrypted_api_key = input.image_encrypted_api_key;
      patch.image_iv = input.image_iv;
      patch.image_auth_tag = input.image_auth_tag;
    }
    const { error } = await this.client
      .from("admin_settings")
      .upsert(patch, { onConflict: "id" });
    if (error) throw error;
  }

  async listSiteEntries(): Promise<SiteEntry[]> {
    const rows: any[] = [];
    for (let from = 0; ; from += READ_PAGE) {
      const { data, error } = await this.client
        .from("site_registry")
        .select("*")
        .order("domain", { ascending: true })
        .range(from, from + READ_PAGE - 1);
      if (error) throw error;
      const page = data ?? [];
      rows.push(...page);
      if (page.length < READ_PAGE) break;
    }
    return rows.map(rowToSiteEntry);
  }

  async listSiteEntryPage({
    query,
    offset,
    limit,
  }: SitePageQuery): Promise<SitePage> {
    let request = this.client
      .from("site_registry")
      .select("*", { count: "exact" })
      .order("domain", { ascending: true });

    const term = escapeFilter(query ?? "");
    if (term) {
      request = request.or(`domain.ilike.%${term}%,name.ilike.%${term}%`);
    }

    const { data, count, error } = await request.range(
      offset,
      offset + limit - 1,
    );
    if (error) throw error;
    return { entries: (data ?? []).map(rowToSiteEntry), total: count ?? 0 };
  }

  async countSiteEntries(): Promise<SiteEntryCounts> {
    const [all, tos] = await Promise.all([
      this.client
        .from("site_registry")
        .select("id", { count: "exact", head: true }),
      this.client
        .from("site_registry")
        .select("id", { count: "exact", head: true })
        .not("tos_url", "is", null)
        .neq("tos_url", ""),
    ]);
    if (all.error) throw all.error;
    if (tos.error) throw tos.error;
    return { total: all.count ?? 0, withTos: tos.count ?? 0 };
  }

  async listSiteDomains(): Promise<string[]> {
    const domains: string[] = [];
    for (let from = 0; ; from += READ_PAGE) {
      const { data, error } = await this.client
        .from("site_registry")
        .select("domain")
        .order("domain", { ascending: true })
        .range(from, from + READ_PAGE - 1);
      if (error) throw error;
      const page = data ?? [];
      for (const row of page) domains.push(row.domain as string);
      if (page.length < READ_PAGE) break;
    }
    return domains;
  }

  async findSiteEntryByDomain(domain: string): Promise<SiteEntry | null> {
    const { data } = await this.client
      .from("site_registry")
      .select("*")
      .eq("domain", domain.trim().toLowerCase())
      .maybeSingle();
    return data ? rowToSiteEntry(data) : null;
  }

  async upsertSiteEntry(input: SiteEntryInput): Promise<SiteEntry> {
    const { data, error } = await this.client
      .from("site_registry")
      .upsert(input, { onConflict: "domain" })
      .select("*")
      .single();
    if (error) throw error;
    return rowToSiteEntry(data);
  }

  async deleteSiteEntry(id: string): Promise<void> {
    const { error } = await this.client
      .from("site_registry")
      .delete()
      .eq("id", id);
    if (error) throw error;
  }

  async upsertSiteEntries(inputs: SiteEntryInput[]): Promise<UpsertSummary> {
    if (inputs.length === 0) return { added: 0, updated: 0 };

    // Which domains already exist, so the import report can distinguish a new
    // site from an overwritten one. Read before writing — afterwards they all
    // look identical.
    const existing = new Set<string>();
    for (const slice of chunk(
      inputs.map((i) => i.domain),
      BULK_CHUNK,
    )) {
      const { data, error } = await this.client
        .from("site_registry")
        .select("domain")
        .in("domain", slice);
      if (error) throw error;
      for (const row of data ?? []) existing.add(row.domain);
    }

    for (const slice of chunk(inputs, BULK_CHUNK)) {
      const { error } = await this.client
        .from("site_registry")
        .upsert(slice, { onConflict: "domain" });
      if (error) throw error;
    }

    const updated = inputs.filter((i) => existing.has(i.domain)).length;
    return { added: inputs.length - updated, updated };
  }

  async createProRequest(input: ProRequestInput): Promise<ProRequest> {
    const { data, error } = await this.client
      .from("pro_requests")
      .insert(input)
      .select("*")
      .single();
    // Thrown as-is: the 23505 from pro_requests_one_pending is what
    // submitProRequest turns into "alreadyPending", the same as setUsername
    // does for a taken name.
    if (error) throw error;
    return rowToProRequest(data);
  }

  async getLatestProRequest(userId: string): Promise<ProRequest | null> {
    const { data } = await this.client
      .from("pro_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? rowToProRequest(data) : null;
  }

  async getProRequestById(id: string): Promise<ProRequest | null> {
    const { data } = await this.client
      .from("pro_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data ? rowToProRequest(data) : null;
  }

  async listProRequests(status?: ProRequestStatus): Promise<ProRequest[]> {
    let query = this.client
      .from("pro_requests")
      .select("*")
      .order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(rowToProRequest);
  }

  async countPendingProRequests(): Promise<number> {
    const { count, error } = await this.client
      .from("pro_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (error) throw error;
    return count ?? 0;
  }

  async decideProRequest(
    id: string,
    patch: ProRequestDecision,
  ): Promise<ProRequest | null> {
    const { data, error } = await this.client
      .from("pro_requests")
      .update({
        status: patch.status,
        decided_by: patch.decided_by,
        decided_at: new Date().toISOString(),
        grant_starts_at: patch.grant_starts_at ?? null,
        grant_ends_at: patch.grant_ends_at ?? null,
      })
      .eq("id", id)
      // Only a pending row may be decided, enforced here rather than only in the
      // action: a stale admin page cannot re-grant, because the update matches
      // no row and returns null.
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? rowToProRequest(data) : null;
  }
}
