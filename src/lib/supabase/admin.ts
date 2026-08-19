import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client that bypasses RLS. Server-only — never import this
 * into client code. Used for app data access and the superadmin seed.
 */
export function createSupabaseAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}
