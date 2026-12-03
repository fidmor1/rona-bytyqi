"use client";
import { NewsletterForm } from "../newsletter-form";
import { useStore } from "../providers";

export function NewsletterSection() {
  const { dict } = useStore();
  return (
    <section className="mt-20 border-t border-line sm:mt-28">
      <div className="container-luxe py-16 text-center sm:py-20">
        <h2 className="text-[22px] font-semibold uppercase tracking-[0.08em] sm:text-[26px]">{dict.home.newsletterTitle}</h2>
        <p className="mx-auto mt-3 max-w-md text-[14px] text-stone">{dict.home.newsletterLead}</p>
        <div className="mx-auto mt-8 max-w-lg text-left"><NewsletterForm source="home" /></div>
      </div>
    </section>
  );
}
