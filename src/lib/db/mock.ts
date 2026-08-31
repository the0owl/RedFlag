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
import { defaultsForEmail, superadminEmail } from "@/lib/auth/roles";
import { buildSampleAnalysis } from "@/lib/analysis/samples";
import { KNOWN_LEGAL_URLS } from "@/lib/analysis/known-sites";

const EMPTY_SETTINGS: AdminSettingsRow = {
  api_base_url: null,
  api_model_name: null,
  api_model_name_secondary: null,
  encrypted_api_key: null,
  iv: null,
  auth_tag: null,
  image_api_base_url: null,
  image_api_model_name: null,
  image_encrypted_api_key: null,
  image_iv: null,
  image_auth_tag: null,
};

interface Store {
  users: Map<string, AppUser>;
  scans: Map<string, Scan>;
  settings: AdminSettingsRow | null;
  /** site_registry rows, keyed by id. */
  sites: Map<string, SiteEntry>;
  /** pro_requests rows, keyed by id. */
  proRequests: Map<string, ProRequest>;
}

// Persist across HMR reloads in dev by stashing on globalThis.
const g = globalThis as unknown as { __itsflagStore?: Store };

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
}

function seed(): Store {
  const users = new Map<string, AppUser>();
  const scans = new Map<string, Scan>();

  const adminEmail = superadminEmail();
  const admin: AppUser = {
    id: "seed-superadmin",
    email: adminEmail,
    ...defaultsForEmail(adminEmail),
    username: "admin",
    subscription_status: null,
    cancel_at_period_end: false,
    current_period_end: null,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    created_at: daysAgo(120),
    deleted_at: null,
    pro_granted_at: null,
    pro_grant_ends_at: null,
    pro_notice_pending: false,
  };
  users.set(admin.id, admin);

  const demoEmail = "demo@itsflag.com";
  const demo: AppUser = {
    id: "seed-demo",
    email: demoEmail,
    ...defaultsForEmail(demoEmail),
    username: "demo",
    subscription_status: null,
    cancel_at_period_end: false,
    current_period_end: null,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    created_at: daysAgo(14),
    deleted_at: null,
    pro_granted_at: null,
    pro_grant_ends_at: null,
    pro_notice_pending: false,
  };
  users.set(demo.id, demo);

  // A second ordinary user, to populate the admin user table.
  const jane: AppUser = {
    id: "seed-jane",
    email: "jane@example.com",
    role: "user",
    is_pro: true,
    scan_credits: 3,
    username: "jane",
    subscription_status: "active",
    cancel_at_period_end: false,
    current_period_end: daysAgo(-16), // ~16 days in the future
    stripe_customer_id: "cus_mock_jane",
    stripe_subscription_id: "sub_mock_jane",
    created_at: daysAgo(40),
    deleted_at: null,
    // An accepted grant that has already run out, so /admin opens with the
    // overdue-grant banner populated in mock mode.
    pro_granted_at: daysAgo(40),
    pro_grant_ends_at: daysAgo(9),
    pro_notice_pending: false,
  };
  users.set(jane.id, jane);

  // Seed a few scans for the demo user so History/Admin have data.
  const seedScans: Array<{ site: string; days: number; lang: "en" | "ar" }> = [
    { site: "tiktok.com", days: 2, lang: "en" },
    { site: "spotify.com", days: 6, lang: "en" },
    { site: "noon.com", days: 9, lang: "ar" },
  ];
  for (const s of seedScans) {
    const analysis = buildSampleAnalysis(s.site, s.lang);
    const id = crypto.randomUUID();
    const scannedUrl = `https://${s.site}/legal/terms`;
    scans.set(id, {
      id,
      user_id: demo.id,
      base_url: s.site,
      scanned_url: scannedUrl,
      toxicity_score: analysis.toxicity_score,
      findings_json: analysis,
      language: s.lang,
      created_at: daysAgo(s.days),
      canonical_url: scannedUrl,
      content_hash: null,
      effective_date: null,
    });
  }

  // One pending application, so /admin/pro-requests has something to review on a
  // fresh local run — the same reason users, scans and sites are seeded.
  const proRequests = new Map<string, ProRequest>();
  const janeRequest: ProRequest = {
    id: crypto.randomUUID(),
    user_id: jane.id,
    status: "pending",
    full_name: "Jane Doe",
    applicant_kind: "blogger",
    profile_url: "https://janereads.example.com",
    found_us_on: "reddit",
    audience_size: "1k_10k",
    country: "Jordan",
    intended_use: "content",
    pitch:
      "I review app terms for my newsletter and want to cite ItsFlag scores.",
    created_at: daysAgo(3),
    decided_at: null,
    decided_by: null,
    grant_starts_at: null,
    grant_ends_at: null,
  };
  proRequests.set(janeRequest.id, janeRequest);

  return { users, scans, settings: null, sites: seedSites(), proRequests };
}

/**
 * Mirror of migration 0003's seed: the curated registry, so dev mode opens the
 * admin panel with the same rows production has. The display name is derived
 * from the domain rather than duplicated ("twitch.tv" -> "Twitch"), which is
 * accurate for every curated entry and leaves one place to edit.
 */
function seedSites(): Map<string, SiteEntry> {
  const sites = new Map<string, SiteEntry>();
  const created = daysAgo(30);
  for (const [domain, tosUrl] of Object.entries(KNOWN_LEGAL_URLS)) {
    const label = domain.split(".")[0];
    const entry: SiteEntry = {
      id: crypto.randomUUID(),
      domain,
      name: label.charAt(0).toUpperCase() + label.slice(1),
      site_url: `https://${domain}`,
      tos_url: tosUrl,
      created_at: created,
      updated_at: created,
    };
    sites.set(entry.id, entry);
  }
  return sites;
}

function store(): Store {
  if (!g.__itsflagStore) g.__itsflagStore = seed();
  return g.__itsflagStore;
}

function sortByCreatedDesc<T extends { created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/**
 * Newest application first, breaking ties by insertion order.
 *
 * A re-application right after a refusal can land in the same millisecond, and
 * `created_at` alone would then leave the stale row first. Map iteration is
 * insertion-ordered, so reversing before the stable sort puts the later insert
 * ahead of its twin.
 */
function newestProRequestFirst(rows: ProRequest[]): ProRequest[] {
  return sortByCreatedDesc([...rows].reverse());
}

class MockDatabase implements Database {
  async getUserById(id: string): Promise<AppUser | null> {
    return store().users.get(id) ?? null;
  }

  async getUserByEmail(email: string): Promise<AppUser | null> {
    const target = email.trim().toLowerCase();
    for (const u of store().users.values()) {
      if (u.email.toLowerCase() === target) return u;
    }
    return null;
  }

  async getUserByStripeCustomerId(
    customerId: string,
  ): Promise<AppUser | null> {
    for (const u of store().users.values()) {
      if (u.stripe_customer_id === customerId) return u;
    }
    return null;
  }

  async ensureUser(input: {
    id: string;
    email: string;
    username?: string | null;
  }): Promise<AppUser> {
    const existing = await this.getUserByEmail(input.email);
    if (existing) return existing;
    // Drop a colliding username rather than failing the account.
    let username = input.username ?? null;
    if (username && (await this.getUserByUsername(username))) username = null;
    const user: AppUser = {
      id: input.id,
      email: input.email,
      ...defaultsForEmail(input.email),
      username,
      subscription_status: null,
      cancel_at_period_end: false,
      current_period_end: null,
      stripe_customer_id: null,
      stripe_subscription_id: null,
      created_at: new Date().toISOString(),
      deleted_at: null,
      pro_granted_at: null,
      pro_grant_ends_at: null,
      pro_notice_pending: false,
    };
    store().users.set(user.id, user);
    return user;
  }

  async getUserByUsername(username: string): Promise<AppUser | null> {
    const target = username.trim().toLowerCase();
    for (const u of store().users.values()) {
      if (u.username && u.username.toLowerCase() === target) return u;
    }
    return null;
  }

  async setUsername(
    id: string,
    username: string,
  ): Promise<{ ok: true; user: AppUser } | { ok: false; reason: "taken" }> {
    const current = store().users.get(id);
    if (!current) throw new Error(`setUsername: no user ${id}`);
    const owner = await this.getUserByUsername(username);
    if (owner && owner.id !== id) return { ok: false, reason: "taken" };
    const updated = { ...current, username };
    store().users.set(id, updated);
    return { ok: true, user: updated };
  }

  async deleteUser(id: string): Promise<void> {
    store().users.delete(id);
  }

  async updateUser(
    id: string,
    patch: Partial<AppUser>,
  ): Promise<AppUser | null> {
    const current = store().users.get(id);
    if (!current) return null;
    const updated = { ...current, ...patch, id: current.id };
    store().users.set(id, updated);
    return updated;
  }

  async decrementCredits(id: string): Promise<AppUser | null> {
    const current = store().users.get(id);
    if (!current) return null;
    const updated = {
      ...current,
      scan_credits: Math.max(0, current.scan_credits - 1),
    };
    store().users.set(id, updated);
    return updated;
  }

  async listUsers(): Promise<AppUser[]> {
    return sortByCreatedDesc([...store().users.values()]);
  }

  async createScan(input: NewScanInput): Promise<Scan> {
    const scan: Scan = {
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ...input,
      canonical_url: input.canonical_url ?? null,
      content_hash: input.content_hash ?? null,
      effective_date: input.effective_date ?? null,
    };
    store().scans.set(scan.id, scan);
    return scan;
  }

  async getScanById(id: string): Promise<Scan | null> {
    return store().scans.get(id) ?? null;
  }

  async findCachedAnalysis(
    canonicalUrl: string,
    language: Locale,
  ): Promise<Scan | null> {
    const matches = [...store().scans.values()].filter(
      (s) => s.canonical_url === canonicalUrl && s.language === language,
    );
    return sortByCreatedDesc(matches)[0] ?? null;
  }

  async listScansByUser(userId: string): Promise<Scan[]> {
    return sortByCreatedDesc(
      [...store().scans.values()].filter((s) => s.user_id === userId),
    );
  }

  async listAllScans(): Promise<Scan[]> {
    return sortByCreatedDesc([...store().scans.values()]);
  }

  async getAdminSettings(): Promise<AdminSettingsRow | null> {
    return store().settings;
  }

  async saveAdminSettings(input: AdminSettingsInput): Promise<void> {
    const prev = store().settings;
    store().settings = {
      ...(prev ?? EMPTY_SETTINGS),
      api_base_url: input.api_base_url,
      api_model_name: input.api_model_name,
      api_model_name_secondary: input.api_model_name_secondary || null,
      // Keep the previously stored key if a new one wasn't supplied.
      encrypted_api_key:
        input.encrypted_api_key ?? prev?.encrypted_api_key ?? null,
      iv: input.iv ?? prev?.iv ?? null,
      auth_tag: input.auth_tag ?? prev?.auth_tag ?? null,
    };
  }

  async saveImageSettings(input: ImageSettingsInput): Promise<void> {
    const prev = store().settings;
    store().settings = {
      ...(prev ?? EMPTY_SETTINGS),
      image_api_base_url: input.image_api_base_url,
      image_api_model_name: input.image_api_model_name,
      image_encrypted_api_key:
        input.image_encrypted_api_key ?? prev?.image_encrypted_api_key ?? null,
      image_iv: input.image_iv ?? prev?.image_iv ?? null,
      image_auth_tag: input.image_auth_tag ?? prev?.image_auth_tag ?? null,
    };
  }

  async listSiteEntries(): Promise<SiteEntry[]> {
    return [...store().sites.values()].sort((a, b) =>
      a.domain.localeCompare(b.domain),
    );
  }

  async listSiteEntryPage({
    query,
    offset,
    limit,
  }: SitePageQuery): Promise<SitePage> {
    const all = await this.listSiteEntries();
    const term = (query ?? "").trim().toLowerCase();
    const matches = term
      ? all.filter(
          (e) =>
            e.domain.includes(term) || e.name.toLowerCase().includes(term),
        )
      : all;
    return {
      entries: matches.slice(offset, offset + limit),
      total: matches.length,
    };
  }

  async countSiteEntries(): Promise<SiteEntryCounts> {
    const all = [...store().sites.values()];
    return {
      total: all.length,
      withTos: all.filter((e) => e.tos_url).length,
    };
  }

  async listSiteDomains(): Promise<string[]> {
    return (await this.listSiteEntries()).map((e) => e.domain);
  }

  async findSiteEntryByDomain(domain: string): Promise<SiteEntry | null> {
    const target = domain.trim().toLowerCase();
    for (const s of store().sites.values()) {
      if (s.domain === target) return s;
    }
    return null;
  }

  async upsertSiteEntry(input: SiteEntryInput): Promise<SiteEntry> {
    const now = new Date().toISOString();
    const existing = await this.findSiteEntryByDomain(input.domain);
    const entry: SiteEntry = {
      id: existing?.id ?? crypto.randomUUID(),
      ...input,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    store().sites.set(entry.id, entry);
    return entry;
  }

  async deleteSiteEntry(id: string): Promise<void> {
    store().sites.delete(id);
  }

  async upsertSiteEntries(inputs: SiteEntryInput[]): Promise<UpsertSummary> {
    let added = 0;
    let updated = 0;
    for (const input of inputs) {
      const existed = await this.findSiteEntryByDomain(input.domain);
      await this.upsertSiteEntry(input);
      if (existed) updated += 1;
      else added += 1;
    }
    return { added, updated };
  }

  async createProRequest(input: ProRequestInput): Promise<ProRequest> {
    const open = [...store().proRequests.values()].find(
      (r) => r.user_id === input.user_id && r.status === "pending",
    );
    if (open) {
      // Mirror Postgres: the partial unique index raises 23505, and the action
      // under test translates that code. Same failure shape in both backends.
      const err = new Error(
        'duplicate key value violates unique constraint "pro_requests_one_pending"',
      ) as Error & { code?: string };
      err.code = "23505";
      throw err;
    }
    const row: ProRequest = {
      id: crypto.randomUUID(),
      status: "pending",
      created_at: new Date().toISOString(),
      decided_at: null,
      decided_by: null,
      grant_starts_at: null,
      grant_ends_at: null,
      ...input,
    };
    store().proRequests.set(row.id, row);
    return row;
  }

  async getLatestProRequest(userId: string): Promise<ProRequest | null> {
    const mine = [...store().proRequests.values()].filter(
      (r) => r.user_id === userId,
    );
    return newestProRequestFirst(mine)[0] ?? null;
  }

  async getProRequestById(id: string): Promise<ProRequest | null> {
    return store().proRequests.get(id) ?? null;
  }

  async listProRequests(status?: ProRequestStatus): Promise<ProRequest[]> {
    const all = [...store().proRequests.values()];
    return newestProRequestFirst(
      status ? all.filter((r) => r.status === status) : all,
    );
  }

  async countPendingProRequests(): Promise<number> {
    return (await this.listProRequests("pending")).length;
  }

  async decideProRequest(
    id: string,
    patch: ProRequestDecision,
  ): Promise<ProRequest | null> {
    const current = store().proRequests.get(id);
    // Pending-only, matching the Supabase update's `.eq("status", "pending")`:
    // a stale admin page cannot decide the same request twice.
    if (!current || current.status !== "pending") return null;
    const updated: ProRequest = {
      ...current,
      status: patch.status,
      decided_by: patch.decided_by,
      decided_at: new Date().toISOString(),
      grant_starts_at: patch.grant_starts_at ?? null,
      grant_ends_at: patch.grant_ends_at ?? null,
    };
    store().proRequests.set(id, updated);
    return updated;
  }

  /** Mock-only test helper. Not on the Database contract: the app never deletes. */
  async deleteProRequest(id: string): Promise<void> {
    store().proRequests.delete(id);
  }
}

let instance: MockDatabase | null = null;

export function getMockDb(): MockDatabase {
  if (!instance) instance = new MockDatabase();
  return instance;
}
