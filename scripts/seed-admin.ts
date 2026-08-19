/**
 * Seeds the superadmin account in LIVE (Supabase) mode.
 *
 *   npm run seed:admin
 *
 * Reads SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD and the Supabase service-role
 * key from your gitignored .env.local. Creates (or updates) the auth user and
 * upserts the matching public.users row as a superadmin with unlimited scans.
 *
 * The password is NEVER hard-coded here — it comes only from the environment.
 * Change it after your first login.
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

// Load .env.local first (secrets), then .env as a fallback (no override).
config({ path: ".env.local" });
config();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = (process.env.SUPERADMIN_EMAIL || "yussefa20002@gmail.com")
  .trim()
  .toLowerCase();
const password = process.env.SUPERADMIN_PASSWORD;

function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

if (!url || !serviceRole) {
  fail(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.",
  );
}
if (!password) {
  fail(
    "Set SUPERADMIN_PASSWORD in .env.local before seeding (it is never stored in source).",
  );
}

const admin = createClient(url, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findAuthUserByEmail(): Promise<string | null> {
  // Fresh projects have few users; one page is plenty. Bump perPage if needed.
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const match = data.users.find(
    (u) => u.email?.trim().toLowerCase() === email,
  );
  return match?.id ?? null;
}

async function main() {
  let userId = await findAuthUserByEmail();

  if (userId) {
    // Ensure the password matches the configured one and the email is confirmed.
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
    });
    if (error) throw error;
    console.log(`• Updated existing auth user for ${email}`);
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    userId = data.user.id;
    console.log(`• Created auth user for ${email}`);
  }

  const { error } = await admin.from("users").upsert(
    {
      id: userId,
      email,
      role: "superadmin",
      is_pro: true,
      scan_credits: 999999,
    },
    { onConflict: "id" },
  );
  if (error) throw error;

  console.log(`\n✅ Superadmin ready: ${email}`);
  console.log("   Role: superadmin · Pro: true · Credits: unlimited");
  console.log("   ⚠  Change this password after your first login.\n");
}

main().catch((err) => {
  console.error("\n✖ Seed failed:", err?.message ?? err, "\n");
  process.exit(1);
});
