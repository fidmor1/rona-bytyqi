import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { tr } from "@/lib/i18n/config";
import { renderMarkdown } from "@/lib/email/markdown";
import { getFaqs, localeFromParam } from "@/lib/storefront/catalog";

export const revalidate = 300;
type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dict = await getDictionary(localeFromParam((await params).locale));
  return { title: dict.faq.title };
}
export default async function FaqPage({ params }: Props) {
  const locale = localeFromParam((await params).locale);
  const [dict, faqs] = await Promise.all([getDictionary(locale), getFaqs()]);
  const ld = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((f) => ({ "@type": "Question", name: tr(f.question, locale), acceptedAnswer: { "@type": "Answer", text: tr(f.answer, locale) } })) };
  return (
    <div className="container-luxe max-w-3xl py-14 lg:py-24">
      {faqs.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
      <h1 className="display text-5xl lg:text-6xl">{dict.faq.title}</h1>
      <div className="mt-12 border-t border-line">
        {faqs.map((f) => (
          <details key={f.id} className="group border-b border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 font-serif text-2xl">
              {tr(f.question, locale)}<span className="text-xl transition-transform group-open:rotate-45">+</span>
            </summary>
            <div className="prose-luxe pb-7" dangerouslySetInnerHTML={{ __html: renderMarkdown(tr(f.answer, locale)) }} />
          </details>
        ))}
        {faqs.length === 0 && <p className="py-10 text-stone">—</p>}
      </div>
    </div>
  );
}
