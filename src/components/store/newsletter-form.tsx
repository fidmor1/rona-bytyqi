"use client";
import { useActionState } from "react";
import clsx from "clsx";
import { subscribeNewsletter, type FormState } from "@/app/[locale]/actions";
import { useStore } from "./providers";

export function NewsletterForm({ tone = "light", source = "footer" }: { tone?: "light" | "dark"; source?: string }) {
  const { dict, locale } = useStore();
  const [state, action, pending] = useActionState<FormState, FormData>(subscribeNewsletter, { ok: false });
  if (state.ok) return <p className="font-serif text-xl italic">{dict.newsletter.thanks}</p>;
  return (
    <form action={action} className="w-full">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="source" value={source} />
      <div className={clsx("flex items-end gap-4 border-b", tone === "dark" ? "border-ivory/40" : "border-ink/30")}>
        <label className="sr-only" htmlFor={`nl-${source}`}>{dict.newsletter.placeholder}</label>
        <input id={`nl-${source}`} name="email" type="email" required placeholder={dict.newsletter.placeholder}
          className={clsx("w-full bg-transparent py-3 text-[15px] outline-none", tone === "dark" ? "placeholder:text-ivory/50" : "placeholder:text-mist")} />
        <button disabled={pending} className="pb-3 text-[11px] uppercase tracking-[0.22em] whitespace-nowrap disabled:opacity-50">{dict.newsletter.subscribe}</button>
      </div>
      {state.error && <p className="mt-2 text-xs text-danger">{state.error === "rate" ? dict.checkout.errors.rate_limited : dict.common.error}</p>}
      <p className={clsx("mt-3 text-[11px]", tone === "dark" ? "text-ivory/50" : "text-stone")}>{dict.newsletter.consent}</p>
    </form>
  );
}
