import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { svc } from "@/lib/admin/a-db";
import { PageHeader } from "@/components/admin/ui";

export const metadata = { title: "Website content" };

export default async function ContentHub() {
  await requireAdmin("content");
  const db = await createClient();
  const [banners, pages, faqs, pendingReviews, templates] = await Promise.all([
    db.from("banners").select("id", { count: "exact", head: true }).eq("is_active", true),
    db.from("pages").select("slug, is_published, needs_legal_review"),
    db.from("faqs").select("id", { count: "exact", head: true }),
    db.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending"),
    svc().from("email_templates").select("key", { count: "exact", head: true }),
  ]);
  const p = pages.data ?? [];
  const tiles = [
    { href: "/admin/content/home", title: "Homepage", text: "Main image and headline, which sections show and in what order, featured dresses." },
    { href: "/admin/content/banners", title: "Banners & announcements", text: `${banners.count ?? 0} active. Promotions with start and end dates.` },
    { href: "/admin/content/pages", title: "Pages & policies", text: `${p.filter((x) => x.is_published).length} of ${p.length} published${p.some((x) => x.needs_legal_review) ? ` · ${p.filter((x) => x.needs_legal_review).length} need legal review` : ""}.` },
    { href: "/admin/content/faqs", title: "FAQ", text: `${faqs.count ?? 0} questions.` },
    { href: "/admin/content/reviews", title: "Reviews", text: pendingReviews.count ? `${pendingReviews.count} waiting for approval.` : "Nothing waiting for approval.", warn: !!pendingReviews.count },
    { href: "/admin/content/emails", title: "E-mail templates", text: `${templates.count ?? 0} automatic e-mails to customers and the studio.` },
    { href: "/admin/content/social", title: "Instagram", text: "Username and posts shown on the homepage." },
  ];
  return (
    <>
      <PageHeader title="Website content" description="Everything customers read on the website. Changes appear on the live site within about a minute." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className={`block rounded-sm border bg-white p-6 transition-colors hover:border-ink ${t.warn ? "border-gold" : "border-line"}`}>
            <h2 className="font-serif text-2xl">{t.title}</h2>
            <p className="mt-2 text-sm text-stone">{t.text}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
