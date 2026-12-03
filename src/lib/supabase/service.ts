import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- no generated Database types; rows are typed in lib/types.ts
let cached: SupabaseClient<any> | null = null;

/**
 * Service-role client: bypasses RLS. Use ONLY on the server, ONLY after the
 * caller has been authorised (see lib/auth/admin.ts), and only for the
 * security-definer business functions or tightly scoped queries.
 */
export function createServiceClient() {
  if (!cached) {
    cached = createClient(publicEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}
