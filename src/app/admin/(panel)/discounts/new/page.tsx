import { requireAdmin } from "@/lib/auth/admin";
import { Card, PageHeader } from "@/components/admin/ui";
import { DiscountForm } from "@/components/admin/discounts/discount-form";
import { loadDiscountOptions } from "@/lib/admin/b-discounts";

export const metadata = { title: "New discount" };

export default async function NewDiscountPage() {
  await requireAdmin("discounts");
  const { products, categories } = await loadDiscountOptions();
  return (
    <div className="max-w-4xl">
      <PageHeader title="New discount" back={{ href: "/admin/discounts", label: "Discounts" }} />
      <Card><DiscountForm products={products} categories={categories} /></Card>
    </div>
  );
}
