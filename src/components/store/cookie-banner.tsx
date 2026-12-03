"use client";
import { useState } from "react";
import Link from "next/link";
import { href } from "@/lib/i18n/config";
import { useConsent, useStore } from "./providers";

export function CookieBanner({ hasPolicy }: { hasPolicy: boolean }) {
  const { dict, locale } = useStore();
  const { bannerOpen, setConsent, consent } = useConsent();
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(consent.analytics);
  const [marketing, setMarketing] = useState(consent.marketing);
  if (!bannerOpen) return null;
  return (
    <div role="dialog" aria-live="polite" aria-label={dict.cookies.title}
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl border border-line bg-ivory p-6 shadow-[0_20px_60px_-20px_rgba(27,25,22,.35)] animate-[fade-up_.6s_ease] sm:inset-x-6 sm:bottom-6">
      <h2 className="font-serif text-2xl">{dict.cookies.title}</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-charcoal">
        {dict.cookies.body}{" "}
        {hasPolicy && <Link href={href("/pages/cookie-policy", locale)} className="underline underline-offset-4">{dict.footer.cookies}</Link>}
      </p>
      {custom && (
        <div className="mt-4 space-y-3 border-t border-line pt-4 text-[13px]">
          <label className="flex items-start gap-3 opacity-70"><input type="checkbox" checked disabled className="mt-1 accent-ink" /><span><b className="font-medium">{dict.cookies.essential}</b> — {dict.cookies.essentialNote}</span></label>
          <label className="flex items-start gap-3"><input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="mt-1 accent-ink" /><span><b className="font-medium">{dict.cookies.analytics}</b> — {dict.cookies.analyticsNote}</span></label>
          <label className="flex items-start gap-3"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-1 accent-ink" /><span><b className="font-medium">{dict.cookies.marketing}</b> — {dict.cookies.marketingNote}</span></label>
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2 sm:flex">
        <button className="btn-primary !h-11 !px-5" onClick={() => setConsent({ analytics: true, marketing: true })}>{dict.cookies.acceptAll}</button>
        <button className="btn-outline !h-11 !px-5" onClick={() => setConsent({ analytics: false, marketing: false })}>{dict.cookies.rejectAll}</button>
        {custom
          ? <button className="col-span-2 text-[11px] uppercase tracking-[0.18em] underline underline-offset-4 sm:ml-auto" onClick={() => setConsent({ analytics, marketing })}>{dict.cookies.save}</button>
          : <button className="col-span-2 text-[11px] uppercase tracking-[0.18em] underline underline-offset-4 sm:ml-auto" onClick={() => setCustom(true)}>{dict.cookies.customise}</button>}
      </div>
    </div>
  );
}
