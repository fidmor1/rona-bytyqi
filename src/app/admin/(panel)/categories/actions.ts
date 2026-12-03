"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { bool, fail, friendlyDbError, i18n, int, ok, optStr, slugify, str, type ActionResult } from "@/lib/admin/catalog";
import { ImageError, removeSiteImage, uploadSiteImage } from "@/lib/admin/images";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
type Kind = "categories" | "collections";

async function save(kind: Kind, form: FormData): Promise<ActionResult> {
  await requireAdmin("categories");
  const id = optStr(form, "id");
  if (id && !uuid.safeParse(id).success) return fail("Invalid item.");
  const name = i18n(form, "name");
  if (!name.en) return fail("The English name is required.");
  const slug = slugify(str(form, "slug") || name.en);
  const sort = int(form, "sort_order");
  if (Number.isNaN(sort as number)) return fail("Sort order must be a whole number.");

  const db = await createClient();
  const row: Record<string, unknown> = {
    name, slug, description: i18n(form, "description"), sort_order: sort ?? 0, is_active: bool(form, "is_active"),
  };
  if (kind === "categories") {
    row.show_in_nav = bool(form, "show_in_nav");
    row.seo_title = i18n(form, "seo_title");
    row.seo_description = i18n(form, "seo_description");
    const parent = optStr(form, "parent_id");
    row.parent_id = parent && uuid.safeParse(parent).success && parent !== id ? parent : null;
  } else {
    row.is_featured = bool(form, "is_featured");
  }

  let oldImage: string | null = null;
  if (id) {
    const { data } = await db.from(kind).select("image_path").eq("id", id).single();
    oldImage = data?.image_path ?? null;
  }
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    try {
      row.image_path = (await uploadSiteImage(file, kind)).path;
    } catch (e) {
      return fail(e instanceof ImageError ? e.message : "Image upload failed.");
    }
  } else if (bool(form, "remove_image")) {
    row.image_path = null;
  }

  const { error } = id ? await db.from(kind).update(row).eq("id", id) : await db.from(kind).insert(row);
  if (error) return fail(friendlyDbError(error.message));
  if (oldImage && row.image_path !== undefined && row.image_path !== oldImage) await removeSiteImage(oldImage).catch(() => undefined);
  revalidatePath("/", "layout");
  return ok(id ? "Saved." : "Created.");
}

async function remove(kind: Kind, form: FormData): Promise<ActionResult> {
  await requireAdmin("categories");
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return fail("Invalid item.");
  const db = await createClient();
  const { data } = await db.from(kind).select("image_path").eq("id", id).single();
  const { error } = await db.from(kind).delete().eq("id", id);
  if (error) return fail(friendlyDbError(error.message));
  await removeSiteImage(data?.image_path).catch(() => undefined);
  revalidatePath("/", "layout");
  return ok("Deleted.");
}

export async function saveCategory(_p: unknown, form: FormData) { return save("categories", form); }
export async function deleteCategory(_p: unknown, form: FormData) { return remove("categories", form); }
export async function saveCollection(_p: unknown, form: FormData) { return save("collections", form); }
export async function deleteCollection(_p: unknown, form: FormData) { return remove("collections", form); }
