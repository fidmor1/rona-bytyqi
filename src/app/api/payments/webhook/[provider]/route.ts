import { NextResponse, type NextRequest } from "next/server";
import { processPaymentNotification } from "@/lib/payments/process-notification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Server-to-server payment notifications (card acquirer / future providers). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const rawBody = await req.text();
  if (rawBody.length > 100_000) return NextResponse.json({ received: false }, { status: 413 });
  const outcome = await processPaymentNotification(provider, { headers: req.headers, rawBody, url: req.url });
  return NextResponse.json(outcome.body, { status: outcome.status });
}
