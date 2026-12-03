import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";
import { processOutbox } from "@/lib/email/outbox";
import { syncEcbRates } from "@/lib/fx";
import { processAbandonedCarts } from "@/lib/marketing/abandoned-carts";
import { logError } from "@/lib/server/log";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Scheduled jobs (see vercel.json). Protected by CRON_SECRET, sent by the
 * scheduler as "Authorization: Bearer <CRON_SECRET>".
 */
function authorised(req: NextRequest): boolean {
  const secret = serverEnv.cronSecret;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const JOBS: Record<string, () => Promise<unknown>> = {
  "expire-reservations": async () => {
    const { data, error } = await createServiceClient().rpc("rb_expire_reservations");
    if (error) throw error;
    return { cancelled: data };
  },
  "send-emails": () => processOutbox(50),
  "sync-exchange-rates": () => syncEcbRates(),
  "abandoned-carts": () => processAbandonedCarts(),
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { job } = await params;
  const run = JOBS[job];
  if (!run) return NextResponse.json({ error: "unknown job" }, { status: 404 });
  try {
    return NextResponse.json({ job, result: await run() });
  } catch (e) {
    await logError(`cron.${job}`, e);
    return NextResponse.json({ job, error: "failed" }, { status: 500 });
  }
}
