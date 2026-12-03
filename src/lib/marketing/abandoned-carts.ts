import "server-only";
import { randomBytes } from "node:crypto";
import { publicEnv } from "@/lib/env";
import { formatMoneyExact } from "@/lib/money";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Abandoned-cart recovery. A cart is captured only when the shopper entered
 * an e-mail at checkout AND agreed to receive e-mails. One reminder is sent
 * after REMINDER_DELAY_MIN; recovered carts (an order with that e-mail
 * exists) are skipped.
 */
const REMINDER_DELAY_MIN = 60;

export interface CapturedItem {
  variantId: string;
  quantity: number;
  name: string;
  size: string;
  color: string;
  unitPriceEurCents: number;
}

export async function saveAbandonedCart(args: { email: string; locale: string; currency: string; items: CapturedItem[] }) {
  if (args.items.length === 0) return;
  const db = createServiceClient();
  const subtotal = args.items.reduce((s, i) => s + i.unitPriceEurCents * i.quantity, 0);
  const { data: existing } = await db.from("abandoned_carts").select("id")
    .eq("email", args.email.toLowerCase()).is("recovered_order_id", null).is("reminder_sent_at", null).maybeSingle();
  if (existing) {
    await db.from("abandoned_carts").update({ items: args.items, subtotal_eur_cents: subtotal, locale: args.locale, currency: args.currency }).eq("id", existing.id);
  } else {
    await db.from("abandoned_carts").insert({
      email: args.email.toLowerCase(), locale: args.locale, currency: args.currency, items: args.items,
      subtotal_eur_cents: subtotal, recovery_token: randomBytes(18).toString("base64url"),
    });
  }
}

export async function processAbandonedCarts(): Promise<{ reminded: number }> {
  const db = createServiceClient();
  const cutoff = new Date(Date.now() - REMINDER_DELAY_MIN * 60_000).toISOString();
  const tooOld = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const { data: carts } = await db.from("abandoned_carts").select("*")
    .is("reminder_sent_at", null).is("recovered_order_id", null)
    .lt("updated_at", cutoff).gt("updated_at", tooOld).limit(100);
  let reminded = 0;
  for (const c of carts ?? []) {
    const { count } = await db.from("orders").select("id", { count: "exact", head: true })
      .eq("email", c.email).gte("created_at", c.created_at);
    const { data: sub } = await db.from("newsletter_subscribers").select("status").eq("email", c.email).maybeSingle();
    if ((count ?? 0) > 0 || sub?.status === "unsubscribed") {
      await db.from("abandoned_carts").update({ reminder_sent_at: new Date().toISOString() }).eq("id", c.id);
      continue;
    }
    const items = (c.items as CapturedItem[]).map((i) => `- ${i.name} — ${i.size} / ${i.color} × ${i.quantity} — ${formatMoneyExact(i.unitPriceEurCents * i.quantity, "EUR")}`).join("\n");
    await db.rpc("rb_enqueue_email", {
      p_to: c.email, p_template: "abandoned_cart", p_locale: c.locale, p_order: null, p_dedupe: `abandoned:${c.id}`,
      p_vars: {
        items,
        recovery_link: `${publicEnv.siteUrl}/${c.locale}/cart?recover=${c.recovery_token}`,
        unsubscribe_link: `${publicEnv.siteUrl}/${c.locale}/unsubscribe?email=${encodeURIComponent(c.email)}&t=${c.recovery_token}`,
      },
    });
    await db.from("abandoned_carts").update({ reminder_sent_at: new Date().toISOString() }).eq("id", c.id);
    reminded++;
  }
  return { reminded };
}
