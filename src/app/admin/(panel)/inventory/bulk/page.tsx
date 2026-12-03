import { requireAdmin } from "@/lib/auth/admin";
import { PageHeader } from "@/components/admin/ui";
import { BulkStockForm } from "@/components/admin/inventory/bulk-stock-form";

export const metadata = { title: "Bulk stock update" };

export default async function BulkStockPage() {
  await requireAdmin("inventory");
  return (
    <>
      <PageHeader title="Bulk stock update" back={{ href: "/admin/inventory", label: "Inventory" }}
        description="Paste a stock count (for example from a spreadsheet): one line per item, SKU and counted quantity. You will see a preview before anything changes." />
      <BulkStockForm />
    </>
  );
}
