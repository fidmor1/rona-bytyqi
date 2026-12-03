"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, type AdminSession } from "@/lib/auth/admin";
import { bool, fail, friendlyDbError, i18n, int, ok, optStr, str, type ActionResult } from "@/lib/admin/catalog";
import { svc } from "@/lib/admin/a-db";
import { BANNER_PLACEMENTS, HOME_SECTIONS } from "@/lib/admin/a-content";
import { ImageError, removeSiteImage, uploadSiteImage } from "@/lib/admin/images";
import { removeSiteVideo, uploadSiteVideo, VideoError } from "@/lib/admin/media";
import { audit } from "@/lib/server/log";
import { createClient } from "@/lib/supabase/server";

const AREA = "content";
const uuid = z.string().uuid();

function done(message: string): ActionResult {
  revalidatePath("/", "layout");
  return ok(message);
}

/** Internal path ("/shop") or absolute https URL. */
function safeLink(v: string | null): string | null | false {
  if (!v) return null;
  if (/^\/(?!\/)[\w\-/?=&#.%]*$/.test(v)) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : false;
  } catch {
    return false;
  }
}

async function setBlock(session: AdminSession, key: string, value: unknown) {
  const db = await createClient();
  return db.from("content_blocks").upsert({ key, value, updated_by: session.userId }, { onConflict: "key" });
}

async function getBlock<T>(key: string): Promise<T | null> {
  const db = await createClient();
  const { data } = await db.from("content_blocks").select("value").eq("key", key).maybeSingle();
  return (data?.value as T) ?? null;
}

async function maybeUpload(form: FormData, field: string, folder: string): Promise<string | undefined | ActionResult> {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return undefined;
  try {
    return (await uploadSiteImage(file, folder)).path;
  } catch (e) {
    return fail(e instanceof ImageError ? e.message : "Image upload failed.");
  }
}

/* ---------------- Homepage ---------------- */

export async function saveHero(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const current = (await getBlock<Record<string, unknown>>("home.hero")) ?? {};
  const href = safeLink(optStr(form, "cta_href"));
  if (href === false) return fail("The button link must start with / (a page on this site) or https://.");
  const next: Record<string, unknown> = {
    ...current,
    eyebrow: i18n(form, "eyebrow"), headline: i18n(form, "headline"), subheadline: i18n(form, "subheadline"),
    cta_label: i18n(form, "cta_label"), cta_href: href ?? "/shop",
  };
  const removed: string[] = [];
  for (const [field, key] of [["image", "image_path"], ["mobile_image", "mobile_image_path"]] as const) {
    const up = await maybeUpload(form, field, "hero");
    if (up && typeof up === "object") return up;
    if (typeof up === "string") {
      if (current[key]) removed.push(current[key] as string);
      next[key] = up;
    } else if (bool(form, `remove_${field}`)) {
      if (current[key]) removed.push(current[key] as string);
      next[key] = null;
    }
  }
  const removedVideos: string[] = [];
  const video = form.get("video");
  if (video instanceof File && video.size > 0) {
    try {
      const path = await uploadSiteVideo(video, "hero");
      if (current.video_path) removedVideos.push(current.video_path as string);
      if (current.video_poster_path) removed.push(current.video_poster_path as string);
      next.video_path = path;
      next.video_poster_path = null; // the mobile/desktop image is used as the poster
    } catch (e) {
      return fail(e instanceof VideoError ? e.message : "Video upload failed.");
    }
  } else if (bool(form, "remove_video")) {
    if (current.video_path) removedVideos.push(current.video_path as string);
    if (current.video_poster_path) removed.push(current.video_poster_path as string);
    next.video_path = null;
    next.video_poster_path = null;
  }
  const { error } = await setBlock(session, "home.hero", next);
  if (error) return fail(friendlyDbError(error.message));
  await Promise.all(removed.map((p) => removeSiteImage(p).catch(() => undefined)));
  await Promise.all(removedVideos.map((p) => removeSiteVideo(p).catch(() => undefined)));
  return done("Homepage hero saved.");
}

export async function saveSections(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const current = (await getBlock<Record<string, unknown>>("home.sections")) ?? {};
  const order = str(form, "order").split(",").filter((k): k is (typeof HOME_SECTIONS)[number] => (HOME_SECTIONS as readonly string[]).includes(k));
  const next: Record<string, unknown> = { ...current };
  for (const k of ["new_arrivals", "best_sellers", "collections", "special_offers", "instagram", "reviews", "newsletter"]) next[k] = bool(form, k);
  next.category_blocks = form.getAll("category_blocks").map(String).filter((s) => /^[a-z0-9-]+$/.test(s)).slice(0, 6);
  next.order = [...new Set([...order, ...HOME_SECTIONS])];
  const { error } = await setBlock(session, "home.sections", next);
  if (error) return fail(friendlyDbError(error.message));
  return done("Homepage sections saved.");
}

export async function saveFeatured(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  let ids: unknown;
  try { ids = JSON.parse(str(form, "ids") || "[]"); } catch { return fail("Invalid selection."); }
  const parsed = z.array(uuid).max(24, "Choose at most 24 products.").safeParse(ids);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid selection.");
  const { error } = await setBlock(session, "home.featured_product_ids", [...new Set(parsed.data)]);
  if (error) return fail(friendlyDbError(error.message));
  return done(parsed.data.length ? `${parsed.data.length} featured products saved.` : "Featured products cleared.");
}

/* ---------------- Banners ---------------- */

const PLACEMENTS = BANNER_PLACEMENTS.map((p) => p.value);

export async function saveBanner(_p: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const id = optStr(form, "id");
  if (id && !uuid.safeParse(id).success) return fail("Invalid banner.");
  const placement = str(form, "placement");
  if (!PLACEMENTS.includes(placement)) return fail("Choose where the banner appears.");
  const title = i18n(form, "title");
  if (!title.en) return fail("The English title is required.");
  const link = safeLink(optStr(form, "link_url"));
  if (link === false) return fail("The link must start with / (a page on this site) or https://.");
  const startsAt = optStr(form, "starts_at");
  const endsAt = optStr(form, "ends_at");
  for (const d of [startsAt, endsAt]) if (d && Number.isNaN(Date.parse(d))) return fail("Invalid date.");
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return fail("The end must be after the start.");
  const sort = int(form, "sort_order");
  if (Number.isNaN(sort as number)) return fail("Order must be a whole number.");

  const db = await createClient();
  const row: Record<string, unknown> = {
    placement, title, body: i18n(form, "body"), cta_label: i18n(form, "cta_label"), link_url: link,
    starts_at: startsAt, ends_at: endsAt, is_active: bool(form, "is_active"), sort_order: sort ?? 0,
  };
  let old: string | null = null;
  if (id) old = (await db.from("banners").select("image_path").eq("id", id).single()).data?.image_path ?? null;
  const up = await maybeUpload(form, "image", "banners");
  if (up && typeof up === "object") return up;
  if (typeof up === "string") row.image_path = up;
  else if (bool(form, "remove_image")) row.image_path = null;
  const { error } = id ? await db.from("banners").update(row).eq("id", id) : await db.from("banners").insert(row);
  if (error) return fail(friendlyDbError(error.message));
  if (old && row.image_path !== undefined && row.image_path !== old) await removeSiteImage(old).catch(() => undefined);
  return done(id ? "Banner saved." : "Banner created.");
}

export async function deleteBanner(_p: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return fail("Invalid banner.");
  const db = await createClient();
  const { data } = await db.from("banners").select("image_path").eq("id", id).single();
  const { error } = await db.from("banners").delete().eq("id", id);
  if (error) return fail(friendlyDbError(error.message));
  if (data?.image_path) await removeSiteImage(data.image_path).catch(() => undefined);
  return done("Banner deleted.");
}

/* ---------------- Pages (service role: pages are super-admin-only under RLS) ---------------- */

const slugRe = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export async function savePage(_p: unknown, form: FormData): Promise<ActionResult<{ slug: string }>> {
  const session = await requireAdmin(AREA);
  const slug = str(form, "slug");
  const isNew = bool(form, "is_new");
  if (!slugRe.test(slug) || slug.length > 80) return fail("The address may only use lowercase letters, numbers and dashes.");
  const title = i18n(form, "title");
  if (!title.en) return fail("The English title is required.");
  const body = { en: String(form.get("body_en") ?? ""), sq: String(form.get("body_sq") ?? "") };
  const needsReview = bool(form, "needs_legal_review");
  const publish = bool(form, "is_published");
  if (publish && needsReview) {
    return fail("This page is marked “needs legal review”. Have it reviewed, untick that box, then publish.");
  }
  if (publish && !body.en.trim()) return fail("Add the English text before publishing.");
  const db = svc();
  const { data: before } = await db.from("pages").select("*").eq("slug", slug).maybeSingle();
  if (isNew && before) return fail("A page with this address already exists.");
  if (!isNew && !before) return fail("Page not found.");
  const row = {
    slug, title, body, seo_description: i18n(form, "seo_description"), is_published: publish,
    needs_legal_review: needsReview, updated_by: session.userId,
  };
  const { error } = isNew ? await db.from("pages").insert(row) : await db.from("pages").update(row).eq("slug", slug);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: isNew ? "page.create" : "page.update", entity: "pages", entityId: slug,
    before: before ? { is_published: before.is_published, needs_legal_review: before.needs_legal_review } : null, after: { is_published: publish, needs_legal_review: needsReview } });
  revalidatePath("/", "layout");
  return ok(publish ? "Saved and published." : "Saved (not published).", { slug });
}

export async function deletePage(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const slug = str(form, "slug");
  const db = svc();
  const { data } = await db.from("pages").select("is_published").eq("slug", slug).maybeSingle();
  if (!data) return fail("Page not found.");
  if (data.is_published) return fail("Unpublish the page before deleting it.");
  const { error } = await db.from("pages").delete().eq("slug", slug);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "page.delete", entity: "pages", entityId: slug });
  return done("Page deleted.");
}

/* ---------------- FAQs (service role: FAQ writes are order-manager-only under RLS) ---------------- */

export async function saveFaq(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const id = optStr(form, "id");
  if (id && !uuid.safeParse(id).success) return fail("Invalid question.");
  const question = i18n(form, "question");
  const answer = i18n(form, "answer");
  if (!question.en || !answer.en) return fail("The English question and answer are required.");
  const sort = int(form, "sort_order");
  if (Number.isNaN(sort as number)) return fail("Order must be a whole number.");
  const row = { question, answer, sort_order: sort ?? 0, is_active: bool(form, "is_active") };
  const db = svc();
  const { error } = id ? await db.from("faqs").update(row).eq("id", id) : await db.from("faqs").insert(row);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: id ? "faq.update" : "faq.create", entity: "faqs", entityId: id, after: row });
  return done(id ? "Saved." : "Question added.");
}

export async function deleteFaq(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return fail("Invalid question.");
  const { error } = await svc().from("faqs").delete().eq("id", id);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "faq.delete", entity: "faqs", entityId: id });
  return done("Question deleted.");
}

/* ---------------- Reviews ---------------- */

export async function moderateReview(_p: unknown, form: FormData): Promise<ActionResult> {
  await requireAdmin(AREA);
  const id = str(form, "id");
  const op = str(form, "op");
  if (!uuid.safeParse(id).success) return fail("Invalid review.");
  const patch: Record<string, unknown> =
    op === "approve" ? { status: "approved" } :
    op === "reject" ? { status: "rejected", is_featured: false } :
    op === "feature" ? { is_featured: true, status: "approved" } :
    op === "unfeature" ? { is_featured: false } : {};
  if (!Object.keys(patch).length) return fail("Unknown action.");
  const db = await createClient();
  const { data, error } = await db.from("reviews").update(patch).eq("id", id).select("id");
  if (error) return fail(friendlyDbError(error.message));
  if (!data?.length) return fail("You do not have permission to change this review.");
  return done({ approve: "Review published.", reject: "Review hidden.", feature: "Shown on the homepage.", unfeature: "Removed from the homepage." }[op]!);
}

export async function deleteReview(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin("settings"); // super admin only (matches RLS)
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return fail("Invalid review.");
  const db = await createClient();
  const { error } = await db.from("reviews").delete().eq("id", id);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "review.delete", entity: "reviews", entityId: id });
  return done("Review deleted.");
}

/* ---------------- E-mail templates (service role: templates are order-manager-only under RLS) ---------------- */

export async function saveEmailTemplate(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const key = str(form, "key");
  const db = svc();
  const { data: before } = await db.from("email_templates").select("subject, body, is_enabled").eq("key", key).maybeSingle();
  if (!before) return fail("Template not found.");
  const subject = i18n(form, "subject");
  const body = { en: String(form.get("body_en") ?? "").trim(), sq: String(form.get("body_sq") ?? "").trim() };
  if (!subject.en || !body.en) return fail("The English subject and text are required.");
  const row = { subject, body, is_enabled: bool(form, "is_enabled"), updated_by: session.userId };
  const { error } = await db.from("email_templates").update(row).eq("key", key);
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "email_template.update", entity: "email_templates", entityId: key, before, after: row });
  revalidatePath("/admin/content/emails", "layout");
  return ok("Template saved. New e-mails use it immediately.");
}

/* ---------------- Instagram (service role: store_settings is super-admin-only under RLS) ---------------- */

export async function saveSocial(_p: unknown, form: FormData): Promise<ActionResult> {
  const session = await requireAdmin(AREA);
  const handle = str(form, "instagram_handle").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
  if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) return fail("That does not look like an Instagram username.");
  const lines = str(form, "instagram_embed_posts").split(/\s+/).filter(Boolean);
  const bad = lines.filter((l) => !/^https:\/\/(www\.)?instagram\.com\/(p|reel)\/[A-Za-z0-9_-]+\/?(\?.*)?$/.test(l));
  if (bad.length) return fail(`These are not Instagram post links: ${bad.slice(0, 3).join(", ")}`);
  if (lines.length > 12) return fail("Add at most 12 posts.");
  const db = svc();
  const { data: before } = await db.from("store_settings").select("value").eq("key", "social").maybeSingle();
  const value = { ...((before?.value as Record<string, unknown>) ?? {}), instagram_handle: handle, instagram_embed_posts: lines.map((l) => l.split("?")[0]) };
  const { error } = await db.from("store_settings").upsert({ key: "social", value }, { onConflict: "key" });
  if (error) return fail(friendlyDbError(error.message));
  await audit({ actorId: session.userId, actorLabel: session.email, action: "settings.social", entity: "store_settings", entityId: "social", before: before?.value, after: value });
  return done("Instagram settings saved.");
}
