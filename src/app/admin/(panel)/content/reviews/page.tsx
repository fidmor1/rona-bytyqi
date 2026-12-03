import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { ReviewActions } from "@/components/admin/content/review-actions";

export const metadata = { title: "Reviews" };
const TABS = [["pending", "Waiting"], ["approved", "Published"], ["rejected", "Hidden"]] as const;

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await requireAdmin("content");
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : "pending";
  const db = await createClient();
  const [{ data }, { count: pending }] = await Promise.all([
    db.from("reviews").select("id, author_name, country, rating, title, body, verified_purchase, status, is_featured, created_at, products(name, slug)").eq("status", status).order("created_at", { ascending: false }).limit(200),
    db.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  return (
    <>
      <PageHeader title="Reviews" back={{ href: "/admin/content", label: "Website content" }}
        description="Customer reviews appear on the website only after you publish them." />
      <nav className="mb-5 flex gap-1 text-sm">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/content/reviews?status=${k}`} className={clsx("rounded-sm px-3 py-1.5", status === k ? "bg-ink text-ivory" : "text-stone hover:text-ink")}>
            {label}{k === "pending" && pending ? ` (${pending})` : ""}
          </Link>
        ))}
      </nav>
      {(data ?? []).length === 0 ? <EmptyState title="No reviews here" /> : (
        <div className="space-y-3">
          {(data ?? []).map((r) => {
            const p = (Array.isArray(r.products) ? r.products[0] : r.products) as { name: Record<string, string>; slug: string } | null;
            return (
              <article key={r.id} className="rounded-sm border border-line bg-white p-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="text-gold" aria-label={`${r.rating} of 5`}>{"★".repeat(r.rating)}<span className="text-line">{"★".repeat(5 - r.rating)}</span></span>
                  <span className="font-medium">{r.author_name}</span>
                  {r.country && <span className="text-xs text-stone">{r.country}</span>}
                  {r.verified_purchase && <StatusBadge status="verified" label="Verified purchase" tone="ok" />}
                  {r.is_featured && <StatusBadge status="featured" label="On homepage" tone="dark" />}
                  <span className="ml-auto text-xs text-stone">{new Date(r.created_at).toLocaleDateString("en-GB")}</span>
                </div>
                {p && <div className="mt-1 text-xs text-stone">on <span className="text-ink">{p.name?.en}</span></div>}
                {r.title && <h3 className="mt-3 font-medium">{r.title}</h3>}
                <p className="mt-1 whitespace-pre-line text-sm text-charcoal">{r.body}</p>
                <div className="mt-4"><ReviewActions id={r.id} status={r.status} featured={r.is_featured} canDelete={session.role === "super_admin"} /></div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
