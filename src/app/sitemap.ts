import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { publicEnv, isSupabaseConfigured } from "@/lib/env";
import { locales } from "@/lib/i18n/config";
import { siteAccessEnabled } from "@/lib/site-access";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (siteAccessEnabled()) return []; // private test deployment
  const base = publicEnv.siteUrl;
  const entry = (path: string, lastModified?: string, priority = 0.6): MetadataRoute.Sitemap[number] => ({
    url: `${base}/en${path}`, lastModified, priority,
    alternates: { languages: Object.fromEntries(locales.map((l) => [l, `${base}/${l}${path}`])) },
  });
  const out: MetadataRoute.Sitemap = [entry("", undefined, 1), entry("/shop", undefined, 0.9), entry("/contact"), entry("/faq")];
  if (!isSupabaseConfigured()) return out;
  const db = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, { auth: { persistSession: false } });
  const [p, c, col, pages] = await Promise.all([
    db.from("products").select("slug, updated_at").eq("status", "published"),
    db.from("categories").select("slug, updated_at").eq("is_active", true),
    db.from("collections").select("slug, updated_at").eq("is_active", true),
    db.from("pages").select("slug, updated_at").eq("is_published", true),
  ]);
  (c.data ?? []).forEach((r) => out.push(entry(`/shop/${r.slug}`, r.updated_at, 0.8)));
  (col.data ?? []).forEach((r) => out.push(entry(`/collections/${r.slug}`, r.updated_at, 0.7)));
  (p.data ?? []).forEach((r) => out.push(entry(`/product/${r.slug}`, r.updated_at, 0.8)));
  (pages.data ?? []).forEach((r) => out.push(entry(`/pages/${r.slug}`, r.updated_at, 0.3)));
  return out;
}
