import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Untyped service-role client for admin modules. (createServiceClient's inferred
 * generic resolves table rows to `never`; this keeps admin code type-checkable.)
 * Use ONLY after requireAdmin().
 */
export function svc(): SupabaseClient {
  return createServiceClient() as unknown as SupabaseClient;
}
