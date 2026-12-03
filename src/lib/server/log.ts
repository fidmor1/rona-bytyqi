import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/** Logs a server-side error to the console and to error_logs (best effort). */
export async function logError(source: string, error: unknown, context: Record<string, unknown> = {}) {
  const message = error instanceof Error
    ? `${error.name}: ${error.message}`
    : error && typeof error === "object" && "message" in error
      ? [(error as { code?: string }).code, (error as { message: string }).message, (error as { details?: string }).details, (error as { hint?: string }).hint].filter(Boolean).join(" | ")
      : String(error);
  console.error(`[${source}]`, message, context);
  try {
    await createServiceClient().from("error_logs").insert({ source, message: message.slice(0, 2000), context });
  } catch {
    // never throw from the logger
  }
}

/** Writes an explicit business audit entry (in addition to table triggers). */
export async function audit(entry: {
  actorId: string | null; actorLabel: string; action: string; entity: string; entityId?: string | null;
  before?: unknown; after?: unknown; ip?: string | null;
}) {
  try {
    await createServiceClient().from("audit_logs").insert({
      actor_id: entry.actorId, actor_label: entry.actorLabel, action: entry.action, entity: entry.entity,
      entity_id: entry.entityId ?? null, before: entry.before ?? null, after: entry.after ?? null, ip: entry.ip ?? null,
    });
  } catch (e) {
    console.error("[audit] failed", e);
  }
}
