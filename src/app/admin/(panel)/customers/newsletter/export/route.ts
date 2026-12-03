import { type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { csvResponse, toCsv } from "@/lib/admin/b-csv";
import { audit } from "@/lib/server/log";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await requireAdmin("customers");
  const status = req.nextUrl.searchParams.get("status");
  const db = await createClient();
  let q = db.from("newsletter_subscribers").select("email, locale, status, source, consent_at, confirmed_at, unsubscribed_at").order("created_at");
  if (status && ["pending", "subscribed", "unsubscribed"].includes(status)) q = q.eq("status", status);
  const { data, error } = await q.limit(50000);
  if (error) return new Response("Export failed", { status: 500 });
  await audit({ actorId: session.userId, actorLabel: session.email, action: "newsletter.export", entity: "newsletter_subscribers", after: { status, count: data?.length } });
  return csvResponse(`newsletter-${status ?? "all"}-${new Date().toISOString().slice(0, 10)}.csv`,
    toCsv(["email", "language", "status", "source", "consent_at", "confirmed_at", "unsubscribed_at"],
      (data ?? []).map((s) => [s.email, s.locale, s.status, s.source, s.consent_at, s.confirmed_at, s.unsubscribed_at])));
}
