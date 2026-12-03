import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Service-role client typed without a generated schema (any rows), for admin
 * worker B pages. Use ONLY after requireAdmin(); it bypasses RLS.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serviceDb(): SupabaseClient<any, "public", any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createServiceClient() as unknown as SupabaseClient<any, "public", any>;
}
