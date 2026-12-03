import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tr } from "@/lib/i18n/config";
import { renderMarkdown } from "@/lib/email/markdown";
import { getPage, localeFromParam } from "@/lib/storefront/catalog";

export const revalidate = 300;
type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: l, slug } = await params;
  const locale = localeFromParam(l);
  const page = await getPage(slug);
  if (!page?.is_published) return {};
  return { title: tr(page.title, locale), description: tr(page.seo_description, locale) || undefined };
}

/** Editable content pages (legal, about, shipping…) managed in Admin → Content. */
export default async function ContentPage({ params }: Props) {
  const { locale: l, slug } = await params;
  const locale = localeFromParam(l);
  const page = await getPage(slug);
  if (!page || !page.is_published) notFound();
  return (
    <article className="container-luxe max-w-3xl py-14 lg:py-24">
      <h1 className="display text-5xl lg:text-6xl">{tr(page.title, locale)}</h1>
      <p className="mt-4 text-xs uppercase tracking-[0.18em] text-stone">
        {new Intl.DateTimeFormat(locale === "sq" ? "sq-AL" : "en-GB", { dateStyle: "long" }).format(new Date(page.updated_at))}
      </p>
      <div className="prose-luxe mt-10" dangerouslySetInnerHTML={{ __html: renderMarkdown(tr(page.body, locale)) }} />
    </article>
  );
}
