"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { href, tr } from "@/lib/i18n/config";
import { fmt } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { placeOrderAction, quoteAction, type QuoteView } from "@/app/[locale]/checkout/actions";
import { track } from "../analytics";
import { usePriceFormatter } from "../price";
import { lineKey, useCart, useStore } from "../providers";

type ErrorCode = keyof ReturnType<typeof useStore>["dict"]["checkout"]["errors"];

function uuid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));
}

export function CheckoutForm({ countries, defaultCountry }: { countries: { code: string; name: string }[]; defaultCountry: string }) {
  const { dict, locale, currency } = useStore();
  const t = dict.checkout;
  const cart = useCart();
  const router = useRouter();
  const money = usePriceFormatter();
  const [f, setF] = useState({ email: "", fullName: "", phone: "", country: defaultCountry, region: "", city: "", postalCode: "", line1: "", line2: "", customerNote: "" });
  const [shippingMethodId, setShipping] = useState<string | null>(null);
  const [paymentMethod, setPayment] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [code, setCode] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [terms, setTerms] = useState(false);
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idem = useRef<string>("");
  if (!idem.current) idem.current = uuid();

  const items = useMemo(() => cart.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, customMeasurements: l.customMeasurements ?? null })), [cart.lines]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!cart.ready || items.length === 0) return;
    let live = true;
    setLoading(true);
    const h = setTimeout(() => {
      quoteAction({ items, country: f.country || null, shippingMethodId, discountCode: code || null, displayCurrency: currency, paymentMethod })
        .then((q) => {
          if (!live) return;
          if (!q.ok) { setError(t.errors[q.error as ErrorCode] ?? t.errors.server_error); return; }
          setQuote(q);
          if (q.selectedShippingId !== shippingMethodId) setShipping(q.selectedShippingId);
          if (!paymentMethod || !q.paymentMethods.some((m) => m.code === paymentMethod)) setPayment(q.paymentMethods[0]?.code ?? null);
        })
        .finally(() => live && setLoading(false));
    }, 250);
    return () => { live = false; clearTimeout(h); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.ready, items, f.country, shippingMethodId, code, currency, paymentMethod]);

  useEffect(() => {
    if (cart.ready && cart.lines.length) track("begin_checkout", { value: cart.lines.reduce((s, l) => s + l.priceEurCents * l.quantity, 0) / 100, currency: "EUR" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.ready]);

  if (!cart.ready) return <div className="mt-10 h-96 animate-pulse bg-porcelain" />;
  if (cart.lines.length === 0) {
    return (
      <div className="mt-10">
        <p className="font-serif text-2xl italic text-stone">{dict.cart.empty}</p>
        <Link href={href("/shop", locale)} className="btn-primary mt-8">{dict.cart.continueShopping}</Link>
      </div>
    );
  }

  const issues = quote?.issues ?? [];
  const noShip = issues.includes("no_shipping_to_country");
  const taxMissing = issues.includes("tax_not_configured");
  const unavailable = issues.includes("product_unavailable");
  const noPayment = quote != null && quote.paymentMethods.length === 0;
  const canSubmit = Boolean(quote && shippingMethodId && paymentMethod && !noShip && !taxMissing && !unavailable && (terms || false)) && !submitting && !loading;
  const charge = quote ? formatMoney(quote.charge.total, quote.chargeCurrency, locale) : "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true); setError(null);
    try {
      const res = await placeOrderAction({
        idempotencyKey: idem.current, locale, ...f, country: f.country, shippingMethodId, paymentMethod, discountCode: code,
        displayCurrency: currency, marketingOptIn: marketing, acceptTerms: terms, items,
      });
      if (!res.ok) {
        setError(t.errors[res.error as ErrorCode] ?? t.errors.server_error);
        if (res.error !== "rate_limited" && res.error !== "server_error") idem.current = uuid();
        setSubmitting(false);
        return;
      }
      cart.clear();
      const p = res.payment;
      if (p.type === "redirect") { window.location.href = p.url; return; }
      if (p.type === "form_post") {
        const form = document.createElement("form");
        form.method = "POST"; form.action = p.url;
        Object.entries(p.fields).forEach(([k, v]) => { const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; form.appendChild(i); });
        document.body.appendChild(form); form.submit();
        return;
      }
      router.push(`${href(`/order/${res.orderNumber}`, locale)}?token=${encodeURIComponent(res.accessToken)}`);
    } catch {
      setError(t.errors.server_error);
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-10 grid gap-12 lg:grid-cols-[1fr_420px] lg:gap-16">
      <div className="grid gap-12">
        <p className="text-sm text-stone">{t.guestNote}</p>
        <Section n={1} title={t.contact}>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className="label">{t.email}</span><input type="email" required autoComplete="email" value={f.email} onChange={set("email")} className="field" /></label>
            <label><span className="label">{t.fullName}</span><input required minLength={2} autoComplete="name" value={f.fullName} onChange={set("fullName")} className="field" /></label>
            <label><span className="label">{t.phone}</span><input type="tel" required autoComplete="tel" pattern="[+0-9 ()./\-]{5,40}" value={f.phone} onChange={set("phone")} className="field" /></label>
          </div>
        </Section>
        <Section n={2} title={t.delivery}>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className="label">{t.country}</span>
              <select required value={f.country} onChange={(e) => { setF({ ...f, country: e.target.value }); setShipping(null); }} className="field" autoComplete="country">
                <option value="" disabled>—</option>
                {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            <label className="sm:col-span-2"><span className="label">{t.street}</span><input required minLength={3} autoComplete="address-line1" value={f.line1} onChange={set("line1")} className="field" /></label>
            <label className="sm:col-span-2"><span className="label">{t.apartment} <span className="text-mist">({dict.common.optional})</span></span><input autoComplete="address-line2" value={f.line2} onChange={set("line2")} className="field" /></label>
            <label><span className="label">{t.city}</span><input required autoComplete="address-level2" value={f.city} onChange={set("city")} className="field" /></label>
            <label><span className="label">{t.postalCode}</span><input autoComplete="postal-code" value={f.postalCode} onChange={set("postalCode")} className="field" /></label>
            <label className="sm:col-span-2"><span className="label">{t.region} <span className="text-mist">({dict.common.optional})</span></span><input autoComplete="address-level1" value={f.region} onChange={set("region")} className="field" /></label>
          </div>
        </Section>
        <Section n={3} title={t.shippingMethod}>
          {!f.country ? <p className="text-sm text-stone">{t.enterAddress}</p>
            : noShip ? <p className="border-l-2 border-gold bg-porcelain px-5 py-4 text-sm">{t.noShipping}</p>
            : (
              <div className="grid gap-3">
                {quote?.shippingOptions.map((o) => (
                  <label key={o.methodId} className={clsx("flex cursor-pointer items-center gap-4 border p-5 transition-colors", shippingMethodId === o.methodId ? "border-ink" : "border-line hover:border-stone")}>
                    <input type="radio" name="shipping" className="accent-ink" checked={shippingMethodId === o.methodId} onChange={() => setShipping(o.methodId)} />
                    <span className="flex-1">
                      <span className="block text-[15px]">{tr(o.name, locale)}</span>
                      {o.minDays != null && <span className="block text-xs text-stone">{fmt(t.estimatedDelivery, { days: fmt(t.days, { min: o.minDays, max: o.maxDays ?? o.minDays }) })}</span>}
                      <span className="mt-1 block text-[11px] text-stone">{o.incoterm === "DDP" ? t.ddpNotice : f.country !== "XK" ? t.dapNotice : ""}</span>
                    </span>
                    <span className="tabular-nums text-sm">{o.isFree || o.priceEurCents === 0 ? t.free : money(o.priceEurCents)}</span>
                  </label>
                ))}
                {loading && !quote && <div className="h-20 animate-pulse bg-porcelain" />}
              </div>
            )}
        </Section>
        <Section n={4} title={t.payment}>
          {noPayment ? <p className="border-l-2 border-gold bg-porcelain px-5 py-4 text-sm">{t.noPaymentMethods}</p> : (
            <div className="grid gap-3">
              {quote?.paymentMethods.map((m) => (
                <label key={m.code} className={clsx("flex cursor-pointer items-start gap-4 border p-5 transition-colors", paymentMethod === m.code ? "border-ink" : "border-line hover:border-stone")}>
                  <input type="radio" name="payment" className="mt-1 accent-ink" checked={paymentMethod === m.code} onChange={() => setPayment(m.code)} />
                  <span>
                    <span className="block text-[15px]">{tr(m.name, locale)}</span>
                    {tr(m.description, locale) && <span className="mt-1 block text-xs leading-relaxed text-stone">{tr(m.description, locale)}</span>}
                  </span>
                </label>
              ))}
              <p className="mt-2 text-xs leading-relaxed text-stone">{t.secure}</p>
            </div>
          )}
        </Section>
        <section className="border-t border-line pt-8">
          <label className="block"><span className="label">{t.note} <span className="text-mist">({dict.common.optional})</span></span>
            <textarea rows={3} maxLength={1000} value={f.customerNote} onChange={set("customerNote")} className="field" /></label>
          <label className="mt-6 flex items-start gap-3 text-sm"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-1 accent-ink" />{t.marketing}</label>
          <label className="mt-3 flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1 accent-ink" />
            <span>{t.terms.split(/(\{terms\}|\{privacy\})/).map((part, i) =>
              part === "{terms}" ? <Link key={i} href={href("/pages/terms-and-conditions", locale)} target="_blank" className="underline">{t.termsLink}</Link>
              : part === "{privacy}" ? <Link key={i} href={href("/pages/privacy-policy", locale)} target="_blank" className="underline">{t.privacyLink}</Link>
              : part)}</span>
          </label>
        </section>
      </div>

      <aside className="h-fit bg-porcelain p-7 lg:sticky lg:top-28">
        <h2 className="font-serif text-2xl">{t.summary}</h2>
        <ul className="mt-5 divide-y divide-line">
          {cart.lines.map((l) => (
            <li key={lineKey(l)} className="flex gap-4 py-4 text-sm">
              <div className="relative h-20 w-14 shrink-0 overflow-hidden bg-champagne">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {l.image ? <img src={l.image} alt="" className="h-full w-full object-cover" /> : <div className="silk h-full w-full" />}
                <span className="absolute -right-0 -top-0 grid h-5 min-w-5 place-items-center bg-ink px-1 text-[10px] text-ivory">{l.quantity}</span>
              </div>
              <div className="flex-1"><p className="font-serif text-base leading-tight">{tr(l.name, locale)}</p><p className="text-xs text-stone">{l.size} · {l.color}</p></div>
              <span className="tabular-nums">{money(l.priceEurCents * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex gap-3 border-t border-line pt-5">
          <input value={codeInput} onChange={(e) => setCodeInput(e.target.value.toUpperCase())} placeholder={t.discountCode} className="field flex-1 bg-transparent" aria-label={t.discountCode} />
          <button type="button" onClick={() => setCode(codeInput.trim())} className="btn-outline h-11 px-5">{t.applyCode}</button>
        </div>
        {quote?.discount.applied && <p className="mt-2 text-xs text-success">{t.codeApplied}</p>}
        {quote?.discount.rejected && <p className="mt-2 text-xs text-danger">{t.errors.discount_invalid}</p>}
        <dl className={clsx("mt-5 grid gap-2 text-sm transition-opacity", loading && "opacity-50")}>
          <Row k={t.subtotal} v={quote ? money(quote.eur.subtotal) : "—"} />
          {quote && quote.eur.discount > 0 && <Row k={t.discount} v={`− ${money(quote.eur.discount)}`} />}
          <Row k={t.shipping} v={!quote?.selectedShippingId ? t.calculated : quote.eur.shipping === 0 ? t.free : money(quote.eur.shipping)} />
          {quote && quote.eur.tax > 0 && <Row k={t.taxes} v={money(quote.eur.tax)} />}
          {quote && quote.eur.duties > 0 && <Row k={t.duties} v={money(quote.eur.duties)} />}
          <div className="mt-3 flex justify-between border-t border-line pt-4 font-serif text-2xl"><dt>{t.total}</dt><dd className="tabular-nums">{quote ? money(quote.eur.total) : "—"}</dd></div>
          {quote && quote.includedVatEur > 0 && <p className="text-xs text-stone">{fmt(t.taxesIncluded, { amount: money(quote.includedVatEur) })}</p>}
          {quote && (currency !== quote.chargeCurrency) && <p className="text-xs text-stone">{fmt(t.chargedIn, { amount: charge, currency: quote.chargeCurrency })}</p>}
        </dl>
        {taxMissing && <p className="mt-4 text-sm text-danger">{t.errors.tax_not_configured}</p>}
        {unavailable && <p className="mt-4 text-sm text-danger">{t.errors.product_unavailable}</p>}
        {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
        <button type="submit" disabled={!canSubmit} className="btn-primary mt-6 h-14 w-full">
          {submitting ? t.placing : quote?.paymentMethods.find((m) => m.code === paymentMethod)?.kind === "card" ? t.placeOrderPay : t.placeOrder}
        </button>
      </aside>
    </form>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-8">
      <h2 className="mb-6 flex items-baseline gap-4 font-serif text-3xl"><span className="text-base text-gold">0{n}</span>{title}</h2>
      {children}
    </section>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between"><dt className="text-stone">{k}</dt><dd className="tabular-nums">{v}</dd></div>;
}
