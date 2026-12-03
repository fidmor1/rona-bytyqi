"use server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { publicEnv } from "@/lib/env";
import { enqueueEmail } from "@/lib/email/outbox";
import { isLocale } from "@/lib/i18n/config";
import { logError } from "@/lib/server/log";
import { rateLimit } from "@/lib/server/rate-limit";
import { createServiceClient } from "@/lib/supabase/service";

export type FormState = { ok: boolean; error?: string | null; message?: string | null };

/** Newsletter sign-up with double opt-in (GDPR): the address is only used after confirmation. */
export async function subscribeNewsletter(_: FormState, form: FormData): Promise<FormState> {
  const email = z.string().trim().toLowerCase().email().max(254).safeParse(form.get("email"));
  const locale = String(form.get("locale") ?? "en");
  if (!email.success) return { ok: false, error: "invalid" };
  if (!(await rateLimit("newsletter", 5, 3600))) return { ok: false, error: "rate" };
  try {
    const db = createServiceClient();
    const { data: existing } = await db.from("newsletter_subscribers").select("status").eq("email", email.data).maybeSingle();
    if (existing?.status === "subscribed") return { ok: true };
    const token = randomBytes(18).toString("base64url");
    await db.from("newsletter_subscribers").upsert({
      email: email.data, locale: isLocale(locale) ? locale : "en", status: "pending", source: String(form.get("source") ?? "website"),
      confirm_token: token, consent_at: new Date().toISOString(),
    }, { onConflict: "email" });
    await enqueueEmail({
      to: email.data, template: "newsletter_confirm", locale,
      variables: { confirm_link: `${publicEnv.siteUrl}/${locale}/newsletter/confirm?token=${token}` },
      dedupeKey: `newsletter:${email.data}:${token}`,
    });
    return { ok: true };
  } catch (e) {
    await logError("newsletter.subscribe", e);
    return { ok: false, error: "server" };
  }
}

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().max(40).optional().default(""),
  subject: z.string().trim().max(160).optional().default(""),
  order_number: z.string().trim().max(40).optional().default(""),
  message: z.string().trim().min(5).max(5000),
  website: z.string().max(0).optional().default(""), // honeypot
});

export async function sendContactMessage(_: FormState, form: FormData): Promise<FormState> {
  const parsed = contactSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await rateLimit("contact", 5, 3600))) return { ok: false, error: "rate" };
  const { website: _hp, ...data } = parsed.data;
  void _hp;
  const { error } = await createServiceClient().from("contact_messages").insert({ ...data, phone: data.phone || null, order_number: data.order_number || null });
  if (error) {
    await logError("contact", error);
    return { ok: false, error: "server" };
  }
  return { ok: true };
}

const reviewSchema = z.object({
  product_id: z.string().uuid(),
  author_name: z.string().trim().min(2).max(80),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional().default(""),
  body: z.string().trim().min(10).max(3000),
  website: z.string().max(0).optional().default(""),
});

/** Reviews are stored as pending and appear only after moderation in the admin. */
export async function submitReview(_: FormState, form: FormData): Promise<FormState> {
  const parsed = reviewSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await rateLimit("review", 3, 3600))) return { ok: false, error: "rate" };
  const { website: _hp, ...data } = parsed.data;
  void _hp;
  const { error } = await createServiceClient().from("reviews").insert({ ...data, title: data.title || null, status: "pending" });
  if (error) {
    await logError("review.submit", error);
    return { ok: false, error: "server" };
  }
  return { ok: true };
}

/** Card data for the wishlist page (ids come from the visitor's browser). */
export async function wishlistProducts(ids: string[]) {
  const clean = ids.filter((i) => /^[0-9a-f-]{36}$/i.test(i)).slice(0, 100);
  if (!clean.length) return [];
  const { listProducts } = await import("@/lib/storefront/catalog");
  return (await listProducts({ ids: clean, pageSize: 100 })).items;
}
