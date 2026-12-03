"use client";
import { NewsletterForm } from "../newsletter-form";
import { useStore } from "../providers";

export function NewsletterSection() {
  const { dict } = useStore();
  return (
    <section className="container-luxe pt-24 sm:pt-32">
      <div className="mx-auto max-w-2xl border-y border-line py-16 text-center">
        <h2 className="display text-4xl sm:text-5xl">{dict.home.newsletterTitle}</h2>
        <p className="mx-auto mt-4 max-w-md text-[15px] text-stone">{dict.home.newsletterLead}</p>
        <div className="mx-auto mt-8 max-w-md text-left"><NewsletterForm source="home" /></div>
      </div>
    </section>
  );
}
