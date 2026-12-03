import "server-only";
import { publicEnv } from "@/lib/env";
import { emailLayout } from "@/lib/email/layout";
import { fillTemplate, markdownToText, renderMarkdown } from "@/lib/email/markdown";
import { getEmailProvider } from "@/lib/email/provider";
import { isLocale, tr, type I18nText, type Locale } from "@/lib/i18n/config";
import { formatMoneyExact } from "@/lib/money";
import { trackingUrlFor, getCarrier } from "@/lib/shipping/carriers";
import { logError } from "@/lib/server/log";
import { orderAccessToken } from "@/lib/server/tokens";
import { createServiceClient } from "@/lib/supabase/service";

const MAX_ATTEMPTS = 6;

interface OutboxRow {
  id: string;
  to_email: string;
  template_key: string;
  locale: string;
  variables: Record<string, unknown>;
  order_id: string | null;
  attempts: number;
}

const STATUS_LABELS: Record<string, I18nText> = {
  requested: { en: "Received", sq: "E pranuar" },
  approved: { en: "Approved", sq: "E aprovuar" },
  rejected: { en: "Declined", sq: "E refuzuar" },
  in_transit: { en: "On its way back to us", sq: "Në rrugë drejt nesh" },
  received: { en: "Received at our studio", sq: "E pranuar në studio" },
  refunded: { en: "Refunded", sq: "E rimbursuar" },
  closed: { en: "Closed", sq: "E mbyllur" },
};

function fmtDate(d: string | null, locale: Locale) {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale === "sq" ? "sq-AL" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d));
}

/** Builds the {{variables}} for an order-related e-mail from current data. */
export async function orderVariables(orderId: string, locale: Locale): Promise<Record<string, string>> {
  const db = createServiceClient();
  const [{ data: o }, { data: items }, { data: shipments }] = await Promise.all([
    db.from("orders").select("*").eq("id", orderId).single(),
    db.from("order_items").select("*").eq("order_id", orderId),
    db.from("shipments").select("*").eq("order_id", orderId).order("created_at", { ascending: false }).limit(1),
  ]);
  if (!o) throw new Error(`Order ${orderId} not found`);
  const { data: method } = await db.from("payment_methods").select("*").eq("code", o.payment_method).single();
  const token = orderAccessToken(o.id);
  const orderLink = `${publicEnv.siteUrl}/${locale}/order/${o.order_number}?token=${token}`;
  const sq = locale === "sq";

  const itemsText = (items ?? [])
    .map((i) => `- ${i.product_name} — ${i.size} / ${i.color} × ${i.quantity} — ${formatMoneyExact(i.line_total_cents, o.currency)}${i.fulfilment_type === "made_to_order" ? (sq ? " (punohet sipas porosisë)" : " (made to order)") : ""}`)
    .join("\n");

  let paymentInstructions = "";
  if (method?.kind === "manual_transfer" && o.payment_status !== "paid") {
    const instr = tr(method.instructions as I18nText, locale);
    paymentInstructions = [
      sq ? `**Si të paguani me ${tr(method.display_name as I18nText, locale)}**` : `**How to pay with ${tr(method.display_name as I18nText, locale)}**`,
      sq ? `Shuma: **${formatMoneyExact(o.total_cents, o.currency)}** · Referenca: **${o.order_number}**` : `Amount: **${formatMoneyExact(o.total_cents, o.currency)}** · Reference: **${o.order_number}**`,
      instr,
      sq ? `Pas dërgimit, shkruani numrin e referencës së transfertës te faqja e porosisë: ${orderLink}`
         : `After sending, enter the transfer reference number on your order page: ${orderLink}`,
      o.reservation_expires_at
        ? (sq ? `Artikujt rezervohen deri më ${fmtDate(o.reservation_expires_at, locale)}.` : `Your items are reserved until ${fmtDate(o.reservation_expires_at, locale)}.`)
        : "",
    ].filter(Boolean).join("\n\n");
  }

  const dispatch = o.estimated_dispatch_from
    ? (sq
      ? `Dërgesa e pritshme nga Kosova: ${fmtDate(o.estimated_dispatch_from, locale)}${o.estimated_dispatch_to && o.estimated_dispatch_to !== o.estimated_dispatch_from ? ` – ${fmtDate(o.estimated_dispatch_to, locale)}` : ""}.`
      : `Expected dispatch from Kosovo: ${fmtDate(o.estimated_dispatch_from, locale)}${o.estimated_dispatch_to && o.estimated_dispatch_to !== o.estimated_dispatch_from ? ` – ${fmtDate(o.estimated_dispatch_to, locale)}` : ""}.`)
    : "";

  const s = shipments?.[0];
  const customsNotice = o.incoterm === "DAP" && o.shipping_address?.country !== "XK"
    ? (sq ? "Për dërgesat ndërkombëtare, tarifat e importit mund të paguhen te dorëzimi." : "For international deliveries, import charges may be payable on delivery.")
    : "";

  return {
    customer_name: o.full_name,
    order_number: o.order_number,
    order_link: orderLink,
    items: itemsText,
    total: formatMoneyExact(o.total_cents, o.currency),
    payment_instructions: paymentInstructions,
    payment_method: tr(method?.display_name as I18nText, "en"),
    dispatch_estimate: dispatch,
    carrier: s ? getCarrier(s.carrier).name : "",
    tracking_number: s?.tracking_number ?? "",
    tracking_url: s ? trackingUrlFor(s.carrier, s.tracking_number, s.tracking_url) ?? "" : "",
    customs_notice: customsNotice,
    review_link: `${orderLink}#review`,
    country: o.shipping_address?.country ?? "",
    admin_link: `${publicEnv.siteUrl}/admin/orders/${o.id}`,
  };
}

async function variablesFor(row: OutboxRow, locale: Locale): Promise<Record<string, string>> {
  const base: Record<string, string> = {};
  if (row.order_id) Object.assign(base, await orderVariables(row.order_id, locale));
  const extra = row.variables ?? {};
  for (const [k, v] of Object.entries(extra)) base[k] = v == null ? "" : String(v);
  if (extra.amount_cents != null && extra.currency) {
    base.refund_amount = formatMoneyExact(Number(extra.amount_cents), String(extra.currency));
  }
  if (typeof extra.return_status === "string") base.return_status = tr(STATUS_LABELS[extra.return_status], locale) || extra.return_status;
  return base;
}

/** Renders a template row for preview or sending. */
export async function renderEmail(templateKey: string, locale: Locale, vars: Record<string, string>) {
  const db = createServiceClient();
  const { data: t, error } = await db.from("email_templates").select("*").eq("key", templateKey).single();
  if (error || !t) throw new Error(`Template ${templateKey} not found`);
  const subject = fillTemplate(tr(t.subject as I18nText, locale), vars).replace(/\s+/g, " ").trim();
  const md = fillTemplate(tr(t.body as I18nText, locale), vars).replace(/\n{3,}/g, "\n\n");
  return {
    subject,
    html: emailLayout(renderMarkdown(md), { preheader: subject, siteUrl: publicEnv.siteUrl }),
    text: markdownToText(md),
  };
}

/**
 * Sends queued e-mails. Safe to run concurrently: rows are claimed with a
 * conditional update. Failed sends are retried with exponential back-off.
 */
export async function processOutbox(limit = 25): Promise<{ sent: number; failed: number; skipped: number }> {
  const provider = getEmailProvider();
  const db = createServiceClient();
  const result = { sent: 0, failed: 0, skipped: 0 };
  if (!provider) return result;

  const { data: rows } = await db
    .from("email_outbox")
    .select("id, to_email, template_key, locale, variables, order_id, attempts")
    .in("status", ["queued", "failed"])
    .lte("send_after", new Date().toISOString())
    .lt("attempts", MAX_ATTEMPTS)
    .order("created_at")
    .limit(limit);

  for (const row of (rows ?? []) as OutboxRow[]) {
    const { data: claimed } = await db.from("email_outbox")
      .update({ status: "sending", attempts: row.attempts + 1 })
      .eq("id", row.id).in("status", ["queued", "failed"]).select("id").maybeSingle();
    if (!claimed) continue;
    const locale: Locale = isLocale(row.locale) ? row.locale : "en";
    try {
      const vars = await variablesFor(row, locale);
      const mail = await renderEmail(row.template_key, locale, vars);
      const sent = await provider.send({ to: row.to_email, ...mail });
      await db.from("email_outbox").update({ status: "sent", sent_at: new Date().toISOString(), provider_id: sent.id, last_error: null }).eq("id", row.id);
      if (row.order_id) {
        await db.from("order_events").insert({ order_id: row.order_id, type: "email", message: `E-mail sent: ${row.template_key}`, actor_label: "system" });
      }
      result.sent++;
    } catch (e) {
      const backoffMin = Math.min(2 ** (row.attempts + 1), 240);
      await db.from("email_outbox").update({
        status: "failed", last_error: e instanceof Error ? e.message.slice(0, 500) : String(e),
        send_after: new Date(Date.now() + backoffMin * 60_000).toISOString(),
      }).eq("id", row.id);
      await logError("email.outbox", e, { id: row.id, template: row.template_key });
      result.failed++;
    }
  }
  return result;
}

/** Queue an e-mail from application code (same dedupe semantics as the DB helper). */
export async function enqueueEmail(args: {
  to: string; template: string; locale: string; variables?: Record<string, unknown>; orderId?: string | null; dedupeKey?: string | null;
}) {
  const { error } = await createServiceClient().rpc("rb_enqueue_email", {
    p_to: args.to, p_template: args.template, p_locale: args.locale, p_vars: args.variables ?? {},
    p_order: args.orderId ?? null, p_dedupe: args.dedupeKey ?? null,
  });
  if (error) await logError("email.enqueue", error, { template: args.template });
}
