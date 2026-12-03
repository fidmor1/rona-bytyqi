"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { retryPayment, submitTransferReference } from "@/app/[locale]/order/[number]/actions";
import { useCart, useStore } from "./providers";

/** Polls while a card payment confirmation from the bank is pending. */
export function AutoRefresh({ seconds = 5, maxTries = 36 }: { seconds?: number; maxTries?: number }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const h = setInterval(() => { if (++n > maxTries) clearInterval(h); else router.refresh(); }, seconds * 1000);
    return () => clearInterval(h);
  }, [router, seconds, maxTries]);
  return null;
}

/** Clears the bag once an order page is reached (covers redirects back from the bank). */
export function ClearCart() {
  const cart = useCart();
  useEffect(() => { if (cart.ready && cart.lines.length) cart.clear(); }, [cart]);
  return null;
}

export function TransferReferenceForm({ number, token }: { number: string; token: string }) {
  const { dict } = useStore();
  const [state, action, pending] = useActionState(submitTransferReference, { ok: false });
  if (state.ok) return <p className="font-serif text-xl italic">{dict.order.referenceSent}</p>;
  return (
    <form action={action} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="token" value={token} />
      <label className="flex-1"><span className="label">{dict.order.referenceLabel}</span><input name="reference" required minLength={4} maxLength={60} className="field" /></label>
      <button disabled={pending} className="btn-primary">{dict.order.submitReference}</button>
      {state.error && <p className="text-sm text-danger">{state.error === "rate" ? dict.checkout.errors.rate_limited : dict.common.error}</p>}
    </form>
  );
}

export function RetryPaymentButton({ number, token, label }: { number: string; token: string; label: string }) {
  const { dict, locale } = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const go = async () => {
    setBusy(true); setErr(false);
    const r = await retryPayment(number, token, locale);
    if ("error" in r) { setErr(true); setBusy(false); return; }
    if (r.type === "redirect") window.location.href = r.url;
    else if (r.type === "form_post") {
      const f = document.createElement("form"); f.method = "POST"; f.action = r.url;
      Object.entries(r.fields).forEach(([k, v]) => { const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; f.appendChild(i); });
      document.body.appendChild(f); f.submit();
    } else { setBusy(false); window.location.reload(); }
  };
  return (
    <div>
      <button onClick={go} disabled={busy} className="btn-primary">{label}</button>
      {err && <p className="mt-2 text-sm text-danger">{dict.common.error}</p>}
    </div>
  );
}
