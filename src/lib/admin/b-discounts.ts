import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Products and categories for the discount restriction pickers. */
export async function loadDiscountOptions() {
  const db = await createClient();
  const [{ data: products }, { data: categories }] = await Promise.all([
    db.from("products").select("id, sku, name, status").neq("status", "archived").order("created_at", { ascending: false }).limit(500),
    db.from("categories").select("id, name").order("sort_order"),
  ]);
  return {
    products: (products ?? []).map((p) => ({ id: p.id as string, label: `${(p.name as { en?: string })?.en ?? p.sku} · ${p.sku}${p.status === "draft" ? " (draft)" : ""}` })),
    categories: (categories ?? []).map((c) => ({ id: c.id as string, label: (c.name as { en?: string })?.en ?? "Category" })),
  };
}
