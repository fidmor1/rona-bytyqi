#!/usr/bin/env node
/**
 * LOCAL TEST SEED — puts the brand's own photo sets on the local demo store.
 *
 * Reads photos from a folder (default: local-assets/photos, which is git-ignored),
 * creates one test product per photo set, uses the photos for the home hero,
 * category tiles and featured collection, and hides the generated
 * placeholder products (DEMO-001 … DEMO-010) so only real photography shows.
 *
 * Product names, prices and descriptions here are TEST values for design
 * review only. Replace them in Admin → Products before launch.
 * Refuses to run against anything other than a local Supabase instance.
 *
 *   node scripts/seed-photos.mjs [photo-folder]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local");
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url)) {
  console.error(`Refusing to seed test photos into a non-local database (${url}).`);
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

const DIR = process.argv[2] ?? new URL("../local-assets/photos/", import.meta.url).pathname;
const files = readdirSync(DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
/** Find a photo by the start of its file name. */
const photo = (prefix) => {
  const f = files.find((x) => x.startsWith(prefix));
  if (!f) throw new Error(`Photo starting with "${prefix}" not found in ${DIR}`);
  return join(DIR, f);
};

async function upload(bucket, prefix, input, widths, { crop } = {}) {
  let img = sharp(input).rotate();
  if (crop) img = img.resize({ width: crop.w, height: crop.h, fit: "cover", position: crop.position ?? "attention" });
  const src = await img.toBuffer();
  const meta = await sharp(src).metadata();
  const id = randomUUID();
  const renditions = {};
  for (const wd of widths.filter((x) => x <= meta.width)) {
    const buf = await sharp(src).resize({ width: wd }).webp({ quality: 84 }).toBuffer();
    const path = `${prefix}/${id}-${wd}.webp`;
    must(await db.storage.from(bucket).upload(path, buf, { contentType: "image/webp", upsert: true }), `upload ${path}`);
    renditions[String(wd)] = path;
  }
  const blur = await sharp(src).resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  const largest = Math.max(...Object.keys(renditions).map(Number));
  return { renditions, storage_path: renditions[String(largest)], width: meta.width, height: meta.height, blur_data_url: `data:image/webp;base64,${blur.toString("base64")}` };
}

/** Side-by-side strip of portrait photos for the wide hero banner. */
async function strip(paths, w, h) {
  const tw = Math.round(w / paths.length);
  const tiles = await Promise.all(paths.map((p) => sharp(p).rotate().resize({ width: tw, height: h, fit: "cover", position: "top" }).toBuffer()));
  return sharp({ create: { width: tw * paths.length, height: h, channels: 3, background: "#ffffff" } })
    .composite(tiles.map((input, i) => ({ input, left: i * tw, top: 0 }))).jpeg({ quality: 90 }).toBuffer();
}

// One test product per photo set (photo order = gallery order).
const SETS = [
  { slug: "chocolate-satin-draped-gown", sku: "TEST-101", name: ["Chocolate Satin Draped Gown", "Fustan sateni çokollatë me drapim"],
    cat: "evening-dresses", ff: "ready_to_ship", price: 145000, color: ["Chocolate", "#4a3328"], nw: true, best: false,
    photos: ["584403523", "587269858"] },
  { slug: "champagne-crystal-halter-gown", sku: "TEST-102", name: ["Champagne Crystal Halter Gown", "Fustan me kristale, shampanjë"],
    cat: "luxury-gowns", ff: "ready_to_ship", price: 189000, color: ["Champagne", "#cdb48c"], nw: false, best: true,
    photos: ["587431557", "586670218", "588769893"] },
  { slug: "turquoise-off-shoulder-gown", sku: "TEST-103", name: ["Turquoise Off-Shoulder Gown", "Fustan bruz me supe të zbuluara"],
    cat: "luxury-gowns", ff: "ready_to_ship", price: 168000, color: ["Turquoise", "#1aa3d6"], nw: true, best: true,
    photos: ["940562446", "941219618", "941107595", "944426679"] },
  { slug: "champagne-feather-corset-gown", sku: "TEST-104", name: ["Champagne Feather Corset Gown", "Fustan me korse dhe pupla, shampanjë"],
    cat: "luxury-gowns", ff: "made_to_order", price: 240000, color: ["Champagne", "#d9c3a5"], nw: false, best: true,
    photos: ["Custom-made piece created for Sheikha Fatima Al Thani. (3)", "Custom-made piece created for Sheikha Fatima Al Thani. (1)", "Custom-made piece created for Sheikha Fatima Al Thani. (2)", "Custom-made piece created for Sheikha Fatima Al Thani..jpg"] },
];
const SIZES = ["XS", "S", "M", "L", "XL"];
const DESC = {
  en: "**Test product for design review.** Name, price and text are placeholders — set the real details in Admin → Products.\n\nPhotographed by RONA BYTYQI.",
  sq: "**Produkt test për rishikimin e dizajnit.** Emri, çmimi dhe teksti janë të përkohshëm — vendosni të dhënat e vërteta te Admin → Produktet.\n\nFotografuar nga RONA BYTYQI.",
};

async function main() {
  console.log(`Seeding LOCAL test photos from ${DIR} …`);
  const cats = must(await db.from("categories").select("id, slug"), "categories");
  const catId = Object.fromEntries(cats.map((c) => [c.slug, c.id]));
  const loc = must(await db.from("inventory_locations").select("id").limit(1).single(), "location");
  const sg = must(await db.from("size_guides").select("id").limit(1).maybeSingle(), "size guide");
  const atelier = must(await db.from("collections").select("id").eq("slug", "the-atelier-edit").maybeSingle(), "collection");

  // Hide the generated placeholder catalogue so only photographed pieces show.
  must(await db.from("products").update({ status: "draft" }).like("sku", "DEMO-%"), "hide demo products");

  const ids = [];
  for (const [i, p] of SETS.entries()) {
    const old = must(await db.from("products").select("id").eq("slug", p.slug).maybeSingle(), "lookup");
    if (old) { ids.push(old.id); console.log(`  ${p.slug} exists, skipping`); continue; }
    const mto = p.ff === "made_to_order";
    const prod = must(await db.from("products").insert({
      slug: p.slug, sku: p.sku, name: { en: p.name[0], sq: p.name[1] }, description: DESC, category_id: catId[p.cat], fulfilment_type: p.ff, status: "published",
      price_cents: p.price, sale_price_cents: null,
      care: { en: "Dry clean only.", sq: "Vetëm pastrim kimik." },
      size_guide_id: sg?.id ?? null, weight_grams: 1800, country_of_manufacture: "XK", hs_code: "620442",
      dispatch_days_min: mto ? null : 2, dispatch_days_max: mto ? null : 4,
      production_days_min: mto ? 15 : null, production_days_max: mto ? 20 : null, production_units: 1,
      allows_custom_measurements: mto, is_featured: true, is_bestseller: p.best, is_new_arrival: p.nw, sort_order: i,
    }).select("id").single(), `product ${p.slug}`);
    ids.push(prod.id);
    if (mto && atelier) must(await db.from("product_collections").insert({ product_id: prod.id, collection_id: atelier.id }), "product_collections");
    for (const [k, ph] of p.photos.entries()) {
      const img = await upload("product-images", `products/${prod.id}`, photo(ph), [640, 1280]);
      must(await db.from("product_images").insert({ product_id: prod.id, ...img, alt: { en: `${p.name[0]}, view ${k + 1}`, sq: `${p.name[1]}, pamja ${k + 1}` }, color: p.color[0], sort_order: k }), "image");
    }
    for (const [vs, size] of SIZES.entries()) {
      const v = must(await db.from("product_variants").insert({ product_id: prod.id, sku: `${p.sku}-${size}`, size, color: p.color[0], color_hex: p.color[1], is_active: true, sort_order: vs }).select("id").single(), "variant");
      if (!mto && size !== "XL") must(await db.rpc("rb_adjust_inventory", { p_variant: v.id, p_location: loc.id, p_change: size === "M" ? 1 : 2, p_reason: "initial_stock", p_note: "test photo seed", p_actor: null, p_actor_label: "seed-photos" }), "stock");
    }
    console.log(`  + ${p.slug} (${p.photos.length} photos)`);
  }
  must(await db.from("content_blocks").upsert({ key: "home.featured_product_ids", value: ids }), "featured");

  // Hero: four looks side by side on desktop, one portrait on phones.
  const heroBuf = await strip([photo("584403523"), photo("587431557"), photo("940562446"), photo("Custom-made piece created for Sheikha Fatima Al Thani. (3)")], 2400, 1100);
  const hero = await upload("site-content", "home", heroBuf, [1280, 2400]);
  const heroM = await upload("site-content", "home", photo("941219618"), [1080]);
  const heroRow = must(await db.from("content_blocks").select("value").eq("key", "home.hero").single(), "hero");
  must(await db.from("content_blocks").update({ value: { ...heroRow.value, image_path: hero.storage_path, mobile_image_path: heroM.storage_path } }).eq("key", "home.hero"), "hero update");

  // Category tiles and featured collection
  const catPhotos = { "evening-dresses": "587269858", "luxury-gowns": "944426679" };
  for (const [slug, ph] of Object.entries(catPhotos)) {
    const img = await upload("site-content", "categories", photo(ph), [800, 1200]);
    must(await db.from("categories").update({ image_path: img.storage_path }).eq("slug", slug), `category ${slug}`);
  }
  const secRow = must(await db.from("content_blocks").select("value").eq("key", "home.sections").single(), "sections");
  must(await db.from("content_blocks").update({ value: { ...secRow.value, category_blocks: Object.keys(catPhotos) } }).eq("key", "home.sections"), "sections update");
  if (atelier) {
    const img = await upload("site-content", "collections", photo("Custom-made piece created for Sheikha Fatima Al Thani. (1)"), [800, 1600]);
    must(await db.from("collections").update({ image_path: img.storage_path, is_featured: true }).eq("id", atelier.id), "collection image");
  }
  must(await db.from("collections").update({ is_featured: false }).eq("slug", "noir"), "noir");
  console.log("Done.");
}

main().catch((e) => { console.error(e); process.exit(1); });
