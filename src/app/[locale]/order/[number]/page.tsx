import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary, fmt } from "@/lib/i18n/dictionaries";
import { href, tr, type I18nText } from "@/lib/i18n/config";
import { formatMoneyExact } from "@/lib/money";
import { renderMarkdown } from "@/lib/email/markdown";
import { loadOrderForViewer } from "@/lib/orders/view";
import { trackingUrlFor } from "@/lib/shipping/carriers";
import { countryName } from "@/lib/countries";
import { localeFromParam, storageUrl } from "@/lib/storefront/catalog";
import { AutoRefresh, ClearCart, RetryPaymentButton, TransferReferenceForm } from "@/components/store/order-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { params: Promise<{ locale: string; number: string }>; searchParams: Promise<{ token?: string; return?: string; cancelled?: string }> };

const STEPS = ["awaiting_payment", "payment_confirmed", "in_production", "ready_for_dispatch", "shipped", "delivered"] as const;

export default async function OrderPage({ params, searchParams }: Props) {
  const { locale: l, number } = await params;
  const sp = await searchParams;
  const locale = localeFromParam(l);
  const dict = await getDictionary(locale);
  const token = sp.token ?? "";
  const view = await loadOrderForViewer(decodeURIComponent(number), token);

  if (!view) {
    return (
      <div className="container-luxe py-24 text-center">
        <h1 className="display text-4xl">{dict.notFound.title}</h1>
        <p className="mx-auto mt-5 max-w-md text-stone">{dict.order.accessDenied}</p>
        <Link href={href("/account", locale)} className="btn-outline mt-8">{dict.account.signIn}</Link>
      </div>
    );
  }
  const { order: o, items, payments, shipments, method, events } = view;
  const money = (c: number) => formatMoneyExact(c, o.currency);
  const date = (d: string | null, withTime = false) => d ? new Intl.DateTimeFormat(locale === "sq" ? "sq-AL" : "en-GB", { dateStyle: "long", timeZone: "Europe/Belgrade", ...(withTime ? { timeStyle: "long" } : {}) }).format(new Date(d)) : "";
  const latest = payments[0];
  const isCard = method?.kind === "card";
  const isTransfer = method?.kind === "manual_transfer";
  const awaiting = o.status === "awaiting_payment";
  const cardPending = isCard && awaiting && latest?.status === "pending" && sp.return === "1";
  const lastFailed = isCard && awaiting && (latest?.status === "failed" || latest?.status === "cancelled" || sp.cancelled === "1");
  const stepIdx = Math.max(0, STEPS.findIndex((s) => s === (o.status === "processing" || o.status === "quality_control" ? "in_production" : o.status === "new" ? "awaiting_payment" : o.status)));
  const addr = o.shipping_address as Record<string, string>;
  const status = (s: string) => (dict.statuses as Record<string, string>)[s] ?? s;
  const firstName = o.full_name.split(" ")[0];

  return (
    <div className="container-luxe py-12 lg:py-20">
      <ClearCart />
      {cardPending && <AutoRefresh />}
      <p className="eyebrow">{fmt(dict.order.title, { number: o.order_number })}</p>
      <h1 className="display mt-4 text-5xl lg:text-6xl">{fmt(dict.order.thanks, { name: firstName })}</h1>
      <p className="mt-4 text-stone">{dict.order.received} {dict.order.placedOn} {date(o.created_at)}.</p>

      {!["cancelled", "returned"].includes(o.status) ? (
        <ol className="mt-12 grid grid-cols-3 gap-y-6 border-y border-line py-8 sm:grid-cols-6">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-col items-center gap-2 text-center">
              <span className={`h-2.5 w-2.5 rounded-full ${i <= stepIdx ? "bg-gold" : "bg-line"}`} />
              <span className={`text-[10px] uppercase tracking-[0.16em] ${i <= stepIdx ? "text-ink" : "text-mist"}`}>{status(s)}</span>
            </li>
          ))}
        </ol>
      ) : <p className="mt-10 badge-sale inline-block">{status(o.status)}</p>}

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_380px]">
        <div className="grid gap-10">
          {cardPending && <Notice>{dict.order.awaitingCard}</Notice>}
          {lastFailed && (
            <div className="border border-danger/40 p-6">
              <p className="text-sm">{dict.order.paymentFailed}</p>
              <div className="mt-4"><RetryPaymentButton number={o.order_number} token={token} label={dict.order.payAgain} /></div>
            </div>
          )}
          {isCard && awaiting && !cardPending && !lastFailed && latest?.status === "pending" && (
            <div><RetryPaymentButton number={o.order_number} token={token} label={dict.order.payNow} /></div>
          )}

          {isTransfer && awaiting && method && (
            <section className="bg-porcelain p-8">
              <h2 className="font-serif text-3xl">{fmt(dict.order.transferTitle, { method: tr(method.display_name as I18nText, locale) })}</h2>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                <div><dt className="label">{dict.order.transferAmount}</dt><dd className="font-serif text-2xl">{money(o.total_cents)}</dd></div>
                <div><dt className="label">{dict.order.transferReference}</dt><dd className="font-serif text-2xl">{o.order_number}</dd></div>
              </dl>
              {tr(method.instructions as I18nText, locale)
                ? <div className="prose-luxe mt-6 text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(tr(method.instructions as I18nText, locale)) }} />
                : <p className="mt-6 text-sm text-stone">{dict.order.transferNotConfigured}</p>}
              {o.reservation_expires_at && <p className="mt-6 text-sm">{fmt(dict.order.transferReserved, { date: date(o.reservation_expires_at, true) })}</p>}
              <p className="mt-2 text-xs text-stone">{dict.order.referenceNote}</p>
              {latest?.customer_reference
                ? <p className="mt-6 font-serif text-xl italic">{dict.order.referenceSent}</p>
                : <TransferReferenceForm number={o.order_number} token={token} />}
            </section>
          )}

          <section>
            <h2 className="eyebrow mb-4">{dict.order.items}</h2>
            <ul className="divide-y divide-line border-y border-line">
              {items.map((i) => (
                <li key={i.id} className="flex gap-5 py-5">
                  <div className="relative h-28 w-20 shrink-0 overflow-hidden bg-champagne">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {i.image_path ? <img src={storageUrl("product-images", i.image_path) ?? ""} alt="" className="h-full w-full object-cover" /> : <div className="silk h-full w-full" />}
                  </div>
                  <div className="flex-1">
                    <p className="font-serif text-xl">{i.product_name}</p>
                    <p className="text-xs text-stone">{i.size} · {i.color} · × {i.quantity}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-gold-deep">{i.fulfilment_type === "made_to_order" ? dict.order.madeToOrder : dict.order.readyToShip}</p>
                    {i.custom_measurements && <p className="mt-1 text-xs text-stone">{dict.order.measurements}: {Object.entries(i.custom_measurements as Record<string, string>).map(([k, v]) => `${k} ${v}`).join(", ")}</p>}
                  </div>
                  <span className="tabular-nums text-sm">{money(i.line_total_cents)}</span>
                </li>
              ))}
            </ul>
          </section>

          {shipments.length > 0 && (
            <section>
              <h2 className="eyebrow mb-4">{dict.order.tracking}</h2>
              {shipments.map((s, idx) => {
                const url = s.tracking_url || (s.tracking_number ? trackingUrlFor(s.carrier, s.tracking_number) : null);
                return (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-4 border border-line p-5 text-sm">
                    <span>{s.carrier.toUpperCase()} {s.service ?? ""} · {s.tracking_number ?? "—"} · {status(s.status)}</span>
                    {url && <a href={url} target="_blank" rel="noopener noreferrer" className="btn-outline h-10">{dict.order.trackParcel}</a>}
                  </div>
                );
              })}
            </section>
          )}

          {events.length > 0 && (
            <section>
              <h2 className="eyebrow mb-4">{dict.order.history}</h2>
              <ol className="grid gap-3 border-l border-line pl-6 text-sm">
                {events.map((e, i) => (
                  <li key={i}><span className="text-stone">{date(e.created_at, true)}</span> — {e.to_status ? status(e.to_status) : e.message}</li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className="h-fit bg-porcelain p-7">
          <dl className="grid gap-2 text-sm">
            <R k={dict.order.status} v={status(o.status)} />
            <R k={dict.order.payment} v={`${tr(method?.display_name as I18nText, locale)} · ${status(o.payment_status)}`} />
            <div className="my-3 border-t border-line" />
            <R k={dict.checkout.subtotal} v={money(o.subtotal_cents)} />
            {o.discount_cents > 0 && <R k={dict.checkout.discount} v={`− ${money(o.discount_cents)}`} />}
            <R k={dict.checkout.shipping} v={o.shipping_cents === 0 ? dict.checkout.free : money(o.shipping_cents)} />
            {o.tax_cents > 0 && <R k={dict.checkout.taxes} v={money(o.tax_cents)} />}
            {o.duties_cents > 0 && <R k={dict.checkout.duties} v={money(o.duties_cents)} />}
            <div className="mt-3 flex justify-between border-t border-line pt-4 font-serif text-2xl"><dt>{dict.order.total}</dt><dd>{money(o.total_cents)}</dd></div>
          </dl>
          {o.estimated_dispatch_from && (
            <p className="mt-6 text-sm"><span className="label">{dict.order.estimatedDispatch}</span>
              {date(o.estimated_dispatch_from)}{o.estimated_dispatch_to && o.estimated_dispatch_to !== o.estimated_dispatch_from ? ` – ${date(o.estimated_dispatch_to)}` : ""}</p>
          )}
          <div className="mt-6 text-sm leading-relaxed">
            <span className="label">{dict.order.delivery}</span>
            {o.full_name}<br />{addr.line1}{addr.line2 ? <>, {addr.line2}</> : null}<br />{[addr.postal_code, addr.city].filter(Boolean).join(" ")}{addr.region ? `, ${addr.region}` : ""}<br />{countryName(addr.country, locale)}
            {o.shipping_method_name && <><br /><span className="text-stone">{o.shipping_method_name}</span></>}
          </div>
          {o.incoterm === "DAP" && addr.country !== "XK" && <p className="mt-4 text-xs text-stone">{dict.checkout.dapNotice}</p>}
          {o.status === "delivered" && <Link href={`${href("/returns", locale)}?order=${o.order_number}&token=${encodeURIComponent(token)}`} className="btn-outline mt-6 w-full">{dict.order.requestReturn}</Link>}
        </aside>
      </div>
    </div>
  );
}

function R({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-4"><dt className="text-stone">{k}</dt><dd className="text-right">{v}</dd></div>;
}
function Notice({ children }: { children: React.ReactNode }) {
  return <p className="border-l-2 border-gold bg-porcelain px-5 py-4 text-sm">{children}</p>;
}
