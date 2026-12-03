"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/server/log";
import { bool, friendlyDbError, optInt, optStr, parseMoney, str, type ActionState } from "@/lib/admin/b-common";
import { localInputToIso } from "@/lib/admin/b-format";

const uuid = z.string().uuid();

export async function saveDiscount(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("discounts");
  const id = str(form, "discountId");
  if (id && !uuid.safeParse(id).success) return { ok: false, error: "Invalid discount." };
  const code = str(form, "code").toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return { ok: false, error: "Code: 3–40 letters, numbers, - or _ (no spaces), e.g. WELCOME10." };
  const type = str(form, "type");
  if (!["percent", "fixed", "free_shipping"].includes(type)) return { ok: false, error: "Choose the discount type." };

  let value = 0;
  if (type === "percent") {
    const p = optInt(form, "percent");
    if (p == null || Number.isNaN(p) || p < 1 || p > 100) return { ok: false, error: "Percentage must be a whole number between 1 and 100." };
    value = p;
  } else if (type === "fixed") {
    const c = parseMoney(str(form, "amount"));
    if (c == null || Number.isNaN(c) || c <= 0) return { ok: false, error: "Enter the discount amount in EUR, e.g. 20.00" };
    value = c;
  }
  const minSubtotal = parseMoney(str(form, "minSubtotal"));
  if (Number.isNaN(minSubtotal) || (minSubtotal != null && minSubtotal < 0)) return { ok: false, error: "Minimum order must be an amount like 150.00" };
  const startsAt = localInputToIso(str(form, "startsAt"));
  const endsAt = localInputToIso(str(form, "endsAt"));
  if (startsAt === "invalid" || endsAt === "invalid") return { ok: false, error: "Check the start and end dates." };
  if (startsAt && endsAt && endsAt <= startsAt) return { ok: false, error: "The end date must be after the start date." };
  const maxUses = optInt(form, "maxUses");
  if (Number.isNaN(maxUses) || (maxUses != null && maxUses < 1)) return { ok: false, error: "Maximum uses must be a whole number of at least 1, or empty for unlimited." };

  const ids = (key: string) => form.getAll(key).map(String).filter((v) => uuid.safeParse(v).success);
  const row = {
    code,
    description: optStr(form, "description"),
    type,
    value,
    min_subtotal_cents: minSubtotal ?? 0,
    starts_at: startsAt,
    ends_at: endsAt,
    max_uses: maxUses,
    once_per_customer: bool(form, "oncePerCustomer"),
    product_ids: ids("productIds"),
    category_ids: ids("categoryIds"),
    is_active: bool(form, "isActive"),
  };
  const db = await createClient();
  const res = id
    ? await db.from("discount_codes").update(row).eq("id", id).select("id").single()
    : await db.from("discount_codes").insert(row).select("id").single();
  if (res.error) return { ok: false, error: res.error.code === "23505" ? "A discount with this code already exists." : friendlyDbError(res.error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: id ? "discount.update" : "discount.create", entity: "discount_codes", entityId: res.data.id, after: row });
  revalidatePath("/admin/discounts");
  if (!id) redirect(`/admin/discounts/${res.data.id}?created=1`);
  revalidatePath(`/admin/discounts/${id}`);
  return { ok: true, message: "Discount saved." };
}

export async function toggleDiscount(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("discounts");
  const id = str(form, "discountId");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid discount." };
  const active = str(form, "active") === "true";
  const db = await createClient();
  const { error } = await db.from("discount_codes").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: active ? "discount.activate" : "discount.deactivate", entity: "discount_codes", entityId: id });
  revalidatePath("/admin/discounts");
  revalidatePath(`/admin/discounts/${id}`);
  return { ok: true, message: active ? "Discount activated." : "Discount deactivated." };
}

export async function deleteDiscount(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireAdmin("discounts");
  const id = str(form, "discountId");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid discount." };
  const db = await createClient();
  const { count } = await db.from("discount_redemptions").select("id", { count: "exact", head: true }).eq("discount_id", id);
  if ((count ?? 0) > 0) return { ok: false, error: "This code has been used on orders, so it is kept for your records. Deactivate it instead." };
  const { error } = await db.from("discount_codes").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyDbError(error) };
  await audit({ actorId: session.userId, actorLabel: session.email, action: "discount.delete", entity: "discount_codes", entityId: id });
  revalidatePath("/admin/discounts");
  redirect("/admin/discounts");
}
