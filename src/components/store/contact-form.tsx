"use client";
import { useActionState } from "react";
import { sendContactMessage, type FormState } from "@/app/[locale]/actions";
import { useStore } from "./providers";

export function ContactForm() {
  const { dict } = useStore();
  const c = dict.contact;
  const [state, action, pending] = useActionState<FormState, FormData>(sendContactMessage, { ok: false });
  if (state.ok) return <p className="self-center font-serif text-3xl italic">{c.sent}</p>;
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <label><span className="label">{c.name}</span><input name="name" required minLength={2} autoComplete="name" className="field" /></label>
      <label><span className="label">{c.email}</span><input name="email" type="email" required autoComplete="email" className="field" /></label>
      <label><span className="label">{c.phone} <span className="text-mist">({dict.common.optional})</span></span><input name="phone" type="tel" autoComplete="tel" className="field" /></label>
      <label><span className="label">{c.orderNumber}</span><input name="order_number" className="field" /></label>
      <label className="sm:col-span-2"><span className="label">{c.subject}</span><input name="subject" maxLength={160} className="field" /></label>
      <label className="sm:col-span-2"><span className="label">{c.message}</span><textarea name="message" required minLength={5} rows={6} className="field" /></label>
      {state.error && <p className="text-sm text-danger sm:col-span-2">{state.error === "rate" ? dict.checkout.errors.rate_limited : dict.common.error}</p>}
      <div className="sm:col-span-2"><button disabled={pending} className="btn-primary">{c.send}</button></div>
    </form>
  );
}
