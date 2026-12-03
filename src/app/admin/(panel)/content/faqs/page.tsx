import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { Card, EmptyState, PageHeader } from "@/components/admin/ui";
import { FaqForm, FaqItem, type FaqView } from "@/components/admin/content/faq-editor";

export const metadata = { title: "FAQ" };

export default async function FaqsPage() {
  await requireAdmin("content");
  const db = await createClient();
  const { data } = await db.from("faqs").select("id, question, answer, sort_order, is_active").order("sort_order").order("created_at");
  const faqs = (data ?? []) as FaqView[];
  return (
    <>
      <PageHeader title="FAQ" back={{ href: "/admin/content", label: "Website content" }} description="Questions and answers shown on the FAQ page, lowest order number first." />
      {faqs.length === 0 ? <EmptyState title="No questions yet" /> : (
        <ul className="divide-y divide-line overflow-hidden rounded-sm border border-line">{faqs.map((f) => <FaqItem key={f.id} faq={f} />)}</ul>
      )}
      <div className="mt-8"><Card title="New question"><FaqForm /></Card></div>
    </>
  );
}
