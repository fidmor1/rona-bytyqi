import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { tr } from "@/lib/i18n/config";
import { PageHeader } from "@/components/admin/ui";
import { NewProductForm } from "@/components/admin/products/new-product-form";

export const metadata = { title: "Add new dress" };

export default async function NewProductPage() {
  await requireAdmin("products");
  const db = await createClient();
  const { data: categories } = await db.from("categories").select("id, name").eq("is_active", true).order("sort_order");
  return (
    <>
      <PageHeader
        title="Add new dress"
        back={{ href: "/admin/products", label: "Products" }}
        description="Name, price, sizes, colours and photos — that’s all you need. You can add fabric, measurements, customs and SEO details afterwards."
      />
      <NewProductForm categories={(categories ?? []).map((c) => ({ id: c.id, name: tr(c.name, "en") }))} />
    </>
  );
}
