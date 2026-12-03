import { Field, ui } from "@/components/admin/ui";
import { ActionForm } from "@/lib/admin/b-form";
import { centsToInput } from "@/lib/admin/b-common";
import { isoToLocalInput } from "@/lib/admin/b-format";
import { saveDiscount } from "@/app/admin/(panel)/discounts/actions";

export interface DiscountRow {
  id: string;
  code: string;
  description: string | null;
  type: "percent" | "fixed" | "free_shipping";
  value: number;
  min_subtotal_cents: number;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  uses_count: number;
  once_per_customer: boolean;
  product_ids: string[];
  category_ids: string[];
  is_active: boolean;
}

export function DiscountForm({ d, products, categories }: {
  d?: DiscountRow;
  products: { id: string; label: string }[];
  categories: { id: string; label: string }[];
}) {
  return (
    <ActionForm action={saveDiscount} submitLabel={d ? "Save discount" : "Create discount"}>
      {d && <input type="hidden" name="discountId" value={d.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" hint="What the customer types at checkout. Not case-sensitive.">
          <input name="code" defaultValue={d?.code ?? ""} placeholder="WELCOME10" className={`${ui.input} uppercase`} />
        </Field>
        <Field label="Internal description" hint="Only you see this.">
          <input name="description" defaultValue={d?.description ?? ""} placeholder="Instagram launch campaign" className={ui.input} />
        </Field>
        <Field label="Type">
          <select name="type" defaultValue={d?.type ?? "percent"} className={ui.select}>
            <option value="percent">Percentage off the dresses</option>
            <option value="fixed">Fixed amount off (EUR)</option>
            <option value="free_shipping">Free shipping</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Percentage" hint="For percentage type">
            <input name="percent" inputMode="numeric" defaultValue={d?.type === "percent" ? d.value : ""} placeholder="10" className={ui.input} />
          </Field>
          <Field label="Amount (EUR)" hint="For fixed type">
            <input name="amount" inputMode="decimal" defaultValue={d?.type === "fixed" ? centsToInput(d.value) : ""} placeholder="20.00" className={ui.input} />
          </Field>
        </div>
        <Field label="Minimum order (EUR)" hint="Value of the dresses before shipping. Empty = no minimum.">
          <input name="minSubtotal" inputMode="decimal" defaultValue={d && d.min_subtotal_cents > 0 ? centsToInput(d.min_subtotal_cents) : ""} className={ui.input} />
        </Field>
        <Field label="Maximum uses in total" hint="Empty = unlimited">
          <input name="maxUses" inputMode="numeric" defaultValue={d?.max_uses ?? ""} className={ui.input} />
        </Field>
        <Field label="Starts" hint="Kosovo time. Empty = immediately.">
          <input type="datetime-local" name="startsAt" defaultValue={isoToLocalInput(d?.starts_at)} className={ui.input} />
        </Field>
        <Field label="Ends" hint="Kosovo time. Empty = never expires.">
          <input type="datetime-local" name="endsAt" defaultValue={isoToLocalInput(d?.ends_at)} className={ui.input} />
        </Field>
        <Field label="Only for these dresses" hint="Hold Ctrl / Cmd to choose several. None chosen = every dress.">
          <select name="productIds" multiple defaultValue={d?.product_ids ?? []} className={`${ui.select} h-40`}>
            {products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="Only for these categories" hint="None chosen = every category.">
          <select name="categoryIds" multiple defaultValue={d?.category_ids ?? []} className={`${ui.select} h-40`}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="oncePerCustomer" defaultChecked={d?.once_per_customer ?? false} className={ui.checkbox} /> Once per customer (by e-mail)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={d?.is_active ?? true} className={ui.checkbox} /> Active</label>
      </div>
    </ActionForm>
  );
}

export function describeDiscount(d: Pick<DiscountRow, "type" | "value" | "min_subtotal_cents">): string {
  const base = d.type === "percent" ? `${d.value}% off` : d.type === "fixed" ? `${(d.value / 100).toFixed(2)} EUR off` : "Free shipping";
  return d.min_subtotal_cents > 0 ? `${base} over ${(d.min_subtotal_cents / 100).toFixed(2)} EUR` : base;
}

export function discountState(d: Pick<DiscountRow, "is_active" | "starts_at" | "ends_at" | "max_uses" | "uses_count">): { status: string; label: string } {
  const now = Date.now();
  if (!d.is_active) return { status: "inactive", label: "Inactive" };
  if (d.ends_at && new Date(d.ends_at).getTime() < now) return { status: "closed", label: "Expired" };
  if (d.max_uses != null && d.uses_count >= d.max_uses) return { status: "closed", label: "Used up" };
  if (d.starts_at && new Date(d.starts_at).getTime() > now) return { status: "pending", label: "Scheduled" };
  return { status: "active", label: "Active" };
}
