import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getSettings, localeFromParam } from "@/lib/storefront/catalog";
import { ContactForm } from "@/components/store/contact-form";

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dict = await getDictionary(localeFromParam((await params).locale));
  return { title: dict.contact.title, description: dict.contact.lead };
}
export default async function ContactPage({ params }: Props) {
  const locale = localeFromParam((await params).locale);
  const [dict, settings] = await Promise.all([getDictionary(locale), getSettings()]);
  const s = settings.store;
  return (
    <div className="container-luxe grid gap-14 py-14 lg:grid-cols-[1fr_1.2fr] lg:py-24">
      <div>
        <p className="eyebrow">{s.name}</p>
        <h1 className="display mt-4 text-5xl lg:text-7xl">{dict.contact.title}</h1>
        <p className="mt-6 max-w-md text-[17px] leading-relaxed text-charcoal">{dict.contact.lead}</p>
        <ul className="mt-10 grid gap-4 text-sm">
          {s.support_email && <li><span className="label">{dict.contact.emailUs}</span><a href={`mailto:${s.support_email}`} className="font-serif text-2xl">{s.support_email}</a></li>}
          {s.phone && <li><span className="label">{dict.contact.phone}</span><a href={`tel:${s.phone.replace(/\s/g, "")}`} className="font-serif text-2xl">{s.phone}</a></li>}
          {s.whatsapp && <li><a href={`https://wa.me/${s.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" className="btn-outline">{dict.contact.whatsapp}</a></li>}
          {s.instagram && <li><a href={s.instagram} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{dict.contact.instagram}</a></li>}
        </ul>
      </div>
      <ContactForm />
    </div>
  );
}
