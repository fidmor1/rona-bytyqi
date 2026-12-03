import "server-only";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}

/**
 * Fixed-window rate limit shared across server instances (Postgres-backed).
 * Returns true when the request is allowed. Fails open if the database is
 * unreachable so a limiter outage never blocks sales.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number, identity?: string): Promise<boolean> {
  const who = identity ?? (await clientIp());
  const key = `${bucket}:${createHash("sha256").update(who).digest("hex").slice(0, 32)}`;
  const { data, error } = await createServiceClient().rpc("rb_rate_limit", {
    p_key: key, p_limit: limit, p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("[rate-limit]", error.message);
    return true;
  }
  return data === true;
}
