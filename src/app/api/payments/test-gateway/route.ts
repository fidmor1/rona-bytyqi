import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { testGatewayAllowed } from "@/lib/payments/registry";
import { buildTestNotification, TEST_GATEWAY_HEADER } from "@/lib/payments/adapters/test-gateway";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * LOCAL TEST GATEWAY (development only). Imitates a bank's hosted payment
 * page: shows the amount and lets the tester approve or decline. Approval
 * sends a SIGNED server-to-server notification to the normal webhook, exactly
 * like a real acquirer would. Returns 404 in production.
 */
function safeReturn(u: string | null): string {
  try {
    const url = new URL(u ?? "", publicEnv.siteUrl);
    return url.origin === new URL(publicEnv.siteUrl).origin ? url.toString() : publicEnv.siteUrl;
  } catch {
    return publicEnv.siteUrl;
  }
}

export async function GET(req: NextRequest) {
  if (!testGatewayAllowed()) return new NextResponse("Not found", { status: 404 });
  const paymentId = req.nextUrl.searchParams.get("payment") ?? "";
  const ret = safeReturn(req.nextUrl.searchParams.get("return"));
  const { data: p } = await createServiceClient().from("payments").select("id, amount_cents, currency, status").eq("id", paymentId).maybeSingle();
  if (!p) return new NextResponse("Unknown payment", { status: 404 });
  const amount = `${(p.amount_cents / 100).toFixed(2)} ${p.currency}`;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test payment</title>
<style>body{font-family:system-ui;background:#222;color:#eee;display:grid;place-items:center;min-height:100vh;margin:0}
.box{background:#333;padding:32px;border-radius:8px;max-width:360px;width:90%}button{width:100%;padding:14px;margin-top:10px;border:0;border-radius:4px;font-size:16px;cursor:pointer}
.ok{background:#3c8d5a;color:#fff}.no{background:#a33;color:#fff}small{color:#f6c453;display:block;margin-bottom:16px}</style></head>
<body><form class="box" method="post"><small>⚠ LOCAL TEST GATEWAY — no real money. Not available in production.</small>
<h2 style="margin:0 0 8px">Pay ${esc(amount)}</h2><p>Payment ${esc(p.id.slice(0, 8))} · status ${esc(p.status)}</p>
<input type="hidden" name="payment" value="${esc(p.id)}"><input type="hidden" name="return" value="${esc(ret)}">
<button class="ok" name="outcome" value="approved">Approve (3-D Secure passed)</button>
<button class="no" name="outcome" value="declined">Decline</button></form></body></html>`;
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

export async function POST(req: NextRequest) {
  if (!testGatewayAllowed()) return new NextResponse("Not found", { status: 404 });
  const form = await req.formData();
  const paymentId = String(form.get("payment") ?? "");
  const outcome = form.get("outcome") === "approved" ? "approved" : "declined";
  const ret = safeReturn(String(form.get("return") ?? ""));
  const { data: p } = await createServiceClient().from("payments").select("id, amount_cents, currency").eq("id", paymentId).maybeSingle();
  if (!p) return new NextResponse("Unknown payment", { status: 404 });
  const { body, signature } = buildTestNotification({ paymentId: p.id, outcome, amountCents: p.amount_cents, currency: p.currency });
  await fetch(new URL("/api/payments/webhook/test_gateway", req.nextUrl.origin), {
    method: "POST", headers: { "content-type": "application/json", [TEST_GATEWAY_HEADER]: signature }, body,
  });
  return NextResponse.redirect(ret, { status: 303 });
}
