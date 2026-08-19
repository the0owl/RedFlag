import type { AppUser, Scan, Locale } from "@/lib/types";
import type {
  Database,
  NewScanInput,
  AdminSettingsRow,
  AdminSettingsInput,
} from "./index";
import { defaultsForEmail, superadminEmail } from "@/lib/auth/roles";
import { buildSampleAnalysis } from "@/lib/analysis/samples";

interface Store {
  users: Map<string, AppUser>;
  scans: Map<string, Scan>;
  settings: AdminSettingsRow | null;
}

// Persist across HMR reloads in dev by stashing on globalThis.
const g = globalThis as unknown as { __redflagStore?: Store };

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
    stripe_customer_id: null,
    stripe_subscription_id: null,
    created_at: daysAgo(120),
  };
  users.set(admin.id, admin);

  const demoEmail = "demo@redflag.ai";
  const demo: AppUser = {
    id: "seed-demo",
    email: demoEmail,
    ...defaultsForEmail(demoEmail),
    stripe_customer_id: null,
    stripe_subscription_id: null,
    created_at: daysAgo(14),
  };
  users.set(demo.id, demo);

  // A second ordinary user, to populate the admin user table.
  const jane: AppUser = {
    id: "seed-jane",
    email: "jane@example.com",
    role: "user",
    is_pro: true,
    scan_credits: 3,
    stripe_customer_id: "cus_mock_jane",
    stripe_subscription_id: "sub_mock_jane",
    created_at: daysAgo(40),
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

  return { users, scans, settings: null };
}

function store(): Store {
  if (!g.__redflagStore) g.__redflagStore = seed();
  return g.__redflagStore;
}

function sortByCreatedDesc<T extends { created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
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

  async ensureUser(input: { id: string; email: string }): Promise<AppUser> {
    const existing = await this.getUserByEmail(input.email);
    if (existing) return existing;
    const user: AppUser = {
      id: input.id,
      email: input.email,
      ...defaultsForEmail(input.email),
      stripe_customer_id: null,
      stripe_subscription_id: null,
      created_at: new Date().toISOString(),
    };
    store().users.set(user.id, user);
    return user;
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
      api_base_url: input.api_base_url,
      api_model_name: input.api_model_name,
      // Keep the previously stored key if a new one wasn't supplied.
      encrypted_api_key:
        input.encrypted_api_key ?? prev?.encrypted_api_key ?? null,
      iv: input.iv ?? prev?.iv ?? null,
      auth_tag: input.auth_tag ?? prev?.auth_tag ?? null,
    };
  }
}

let instance: MockDatabase | null = null;

export function getMockDb(): MockDatabase {
  if (!instance) instance = new MockDatabase();
  return instance;
}
