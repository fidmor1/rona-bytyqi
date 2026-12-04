#!/usr/bin/env node
/**
 * LOCAL DEMO SEED — for design review on a developer machine only.
 *
 * Creates clearly-labelled demo products (DEMO-xxx SKUs) with generated
 * abstract placeholder images, demo shipping rates, a demo tax rule, demo
 * exchange rates, weekly production capacity and a demo admin login.
 * None of these values are real business data. The script refuses to run
 * against anything other than a local Supabase instance.
 *
 *   node scripts/seed-demo.mjs
 */
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { checkTarget, loadEnv, plainArgs } from "./lib/target.mjs";

// ---- env (.env.local) ------------------------------------------------------
await loadEnv();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local");
const target = checkTarget(url);
const db = createClient(url, key, { auth: { persistSession: false } });
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

// ---- placeholder image generator -------------------------------------------
const hex = (h) => h.replace("#", "");
function shade(h, f) {
  const n = parseInt(hex(h), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
function gownSvg({ w = 1200, h = 1600, dress, bgTop, bgBottom, silhouette = "gown", zoom = 1, dx = 0, flip = false, label = true }) {
  const cx = 600;
  const skirt = {
    gown: "M 520 660 C 470 900 360 1200 250 1470 Q 600 1530 950 1470 C 840 1200 730 900 680 660 Z",
    mermaid: "M 525 660 C 505 820 520 1000 560 1180 C 470 1300 380 1420 330 1480 Q 600 1520 870 1480 C 820 1420 730 1300 640 1180 C 680 1000 695 820 675 660 Z",
    cocktail: "M 520 660 C 490 760 440 900 400 1040 Q 600 1080 800 1040 C 760 900 710 760 680 660 Z",
    column: "M 528 660 C 520 900 510 1200 470 1470 Q 600 1495 730 1470 C 690 1200 680 900 672 660 Z",
  }[silhouette];
  const bodice = "M 540 410 C 560 395 580 392 600 405 C 620 392 640 395 660 410 C 668 500 676 590 680 662 Q 600 676 520 662 C 524 590 532 500 540 410 Z";
  const straps = silhouette === "column"
    ? `<path d="M 548 412 L 560 300 M 652 412 L 640 300" stroke="${shade(dress, -0.2)}" stroke-width="5" fill="none"/>`
    : `<path d="M 540 412 C 520 380 515 350 530 330 M 660 412 C 680 380 685 350 670 330" stroke="${shade(dress, -0.15)}" stroke-width="4" fill="none" opacity=".7"/>`;
  const folds = [0.18, 0.35, 0.5, 0.65, 0.82].map((t, i) => {
    const x0 = 528 + 144 * t, x1 = 270 + 660 * t;
    return `<path d="M ${x0} 680 C ${x0 + (i % 2 ? 20 : -20)} 950 ${x1 + (i % 2 ? -30 : 30)} 1200 ${x1} 1470" stroke="${i % 2 ? shade(dress, 0.35) : shade(dress, -0.35)}" stroke-width="${10 + i * 3}" fill="none" opacity=".18" filter="url(#soft)"/>`;
  }).join("");
  const t = `translate(${w / 2} ${h / 2}) scale(${flip ? -zoom : zoom} ${zoom}) translate(${-cx + dx} ${-800})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bgTop}"/><stop offset="1" stop-color="${bgBottom}"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".38" r=".6"><stop offset="0" stop-color="#ffffff" stop-opacity=".35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <linearGradient id="fabric" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${shade(dress, -0.35)}"/><stop offset=".42" stop-color="${shade(dress, 0.18)}"/>
      <stop offset=".58" stop-color="${dress}"/><stop offset="1" stop-color="${shade(dress, -0.4)}"/>
    </linearGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="28"/></filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" fill="url(#glow)"/>
  <g transform="${t}">
    <ellipse cx="600" cy="1490" rx="380" ry="36" fill="#000" opacity=".16" filter="url(#shadow)"/>
    ${straps}
    <path d="${skirt}" fill="url(#fabric)"/>
    <clipPath id="skirtClip"><path d="${skirt}"/></clipPath>
    <g clip-path="url(#skirtClip)">${folds}</g>
    <path d="${bodice}" fill="url(#fabric)"/>
    <path d="M 522 660 Q 600 674 678 660" stroke="${shade(dress, 0.45)}" stroke-width="5" fill="none" opacity=".55"/>
  </g>
  ${label ? `<text x="40" y="${h - 40}" font-family="Helvetica, Arial, sans-serif" font-size="22" letter-spacing="6" fill="#000" opacity=".28">DEMO IMAGE</text>` : ""}
</svg>`;
}

async function uploadImage(bucket, prefix, svg, widths) {
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const meta = await sharp(png).metadata();
  const id = randomUUID();
  const renditions = {};
  for (const wd of widths.filter((x) => x <= meta.width)) {
    const buf = await sharp(png).resize({ width: wd }).webp({ quality: 82 }).toBuffer();
    const path = `${prefix}/${id}-${wd}.webp`;
    must(await db.storage.from(bucket).upload(path, buf, { contentType: "image/webp", upsert: true }), `upload ${path}`);
    renditions[String(wd)] = path;
  }
  const blur = await sharp(png).resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  const largest = Math.max(...Object.keys(renditions).map(Number));
  return { renditions, storage_path: renditions[String(largest)], width: meta.width, height: meta.height, blur_data_url: `data:image/webp;base64,${blur.toString("base64")}` };
}

// ---- demo catalogue ----------------------------------------------------------
const BG = [["#f3ece2", "#e4d6c3"], ["#ece4da", "#d9cbb8"], ["#efe9e3", "#ddd2c6"], ["#e9e2d8", "#cdbfae"]];
const PRODUCTS = [
  { slug: "aurora-silk-gown", name: ["Aurora Silk Gown", "Fustani i mëndafshtë Aurora"], cat: "luxury-gowns", price: 189000, sale: null, ff: "made_to_order", sil: "gown", colors: [["Champagne", "#d8c29e"], ["Ivory", "#efe6d6"]], featured: true, best: true, nw: true, coll: ["the-atelier-edit"] },
  { slug: "noir-column-dress", name: ["Noir Column Dress", "Fustani kolonë Noir"], cat: "evening-dresses", price: 92000, sale: null, ff: "ready_to_ship", sil: "column", colors: [["Black", "#1f1c1a"]], featured: true, best: true, nw: false, coll: ["noir"] },
  { slug: "emerald-mermaid-gown", name: ["Emerald Mermaid Gown", "Fustani sirenë Emerald"], cat: "luxury-gowns", price: 145000, sale: null, ff: "made_to_order", sil: "mermaid", colors: [["Emerald", "#24503f"]], featured: true, best: false, nw: true, coll: ["the-atelier-edit"] },
  { slug: "blush-cocktail-dress", name: ["Blush Cocktail Dress", "Fustan kokteji Blush"], cat: "cocktail-dresses", price: 54000, sale: 43000, ff: "ready_to_ship", sil: "cocktail", colors: [["Blush", "#e3bfb6"], ["Ivory", "#efe6d6"]], featured: false, best: true, nw: false, coll: [] },
  { slug: "midnight-velvet-gown", name: ["Midnight Velvet Gown", "Fustani prej kadifeje Midnight"], cat: "luxury-gowns", price: 168000, sale: null, ff: "made_to_order", sil: "gown", colors: [["Midnight", "#1f2742"]], featured: true, best: false, nw: true, coll: ["noir"] },
  { slug: "bordeaux-satin-dress", name: ["Bordeaux Satin Dress", "Fustani i satenit Bordeaux"], cat: "evening-dresses", price: 78000, sale: 62000, ff: "ready_to_ship", sil: "mermaid", colors: [["Bordeaux", "#5d1f2b"]], featured: false, best: true, nw: false, coll: [] },
  { slug: "pearl-column-gown", name: ["Pearl Column Gown", "Fustani kolonë Pearl"], cat: "evening-dresses", price: 98000, sale: null, ff: "ready_to_ship", sil: "column", colors: [["Pearl", "#e8e2d9"], ["Silver", "#bfbfc4"]], featured: false, best: false, nw: true, coll: ["the-atelier-edit"] },
  { slug: "gilded-cocktail-dress", name: ["Gilded Cocktail Dress", "Fustan kokteji Gilded"], cat: "cocktail-dresses", price: 61000, sale: null, ff: "ready_to_ship", sil: "cocktail", colors: [["Gold", "#b9965c"]], featured: false, best: false, nw: true, coll: [] },
  { slug: "rose-tulle-gown", name: ["Rose Tulle Gown", "Fustani prej tylli Rose"], cat: "luxury-gowns", price: 132000, sale: null, ff: "made_to_order", sil: "gown", colors: [["Rose", "#b97c80"]], featured: false, best: true, nw: false, coll: [] },
  { slug: "onyx-mermaid-dress", name: ["Onyx Mermaid Dress", "Fustani sirenë Onyx"], cat: "evening-dresses", price: 86000, sale: null, ff: "ready_to_ship", sil: "mermaid", colors: [["Black", "#1f1c1a"], ["Emerald", "#24503f"]], featured: false, best: false, nw: false, coll: ["noir"] },
];
const SIZES = ["XS", "S", "M", "L", "XL"];
const DESC = {
  en: "**Demo product for design review.** Replace this text with the real description in Admin → Products.\n\nA fluid silhouette cut on the bias, with a sculpted bodice and a softly pooling hem. Finished by hand in our studio.",
  sq: "**Produkt demo për rishikimin e dizajnit.** Zëvendësojeni këtë tekst me përshkrimin e vërtetë te Admin → Produktet.\n\nNjë siluetë e rrjedhshme, me korse të modeluar dhe fund që bie butë. E përfunduar me dorë në studion tonë.",
};

async function main() {
  console.log("Seeding LOCAL demo data …");

  // Settings (demo values)
  const settings = [
    ["store", { name: "RONA BYTYQI", tagline: { en: "Elegance Without Boundaries.", sq: "Elegancë pa kufij." }, support_email: "atelier@example.com", phone: "", whatsapp: "+38300000000", instagram: "https://instagram.com/" }],
    ["fulfilment", { dispatch_days_min: 2, dispatch_days_max: 4 }],
    ["production", { weekly_capacity_units: 12, booking_horizon_weeks: 26, working_weekdays: [1, 2, 3, 4, 5] }],
  ];
  for (const [k, v] of settings) {
    const cur = must(await db.from("store_settings").select("value").eq("key", k).maybeSingle(), `read ${k}`);
    must(await db.from("store_settings").upsert({ key: k, value: { ...(cur?.value ?? {}), ...v } }), `setting ${k}`);
  }
  // Demo exchange rates (marked manual; real deployments sync from the ECB)
  must(await db.from("exchange_rates").upsert([
    { currency: "USD", rate: 1.08, source: "demo", is_manual: true },
    { currency: "GBP", rate: 0.85, source: "demo", is_manual: true },
    { currency: "CHF", rate: 0.94, source: "demo", is_manual: true },
  ]), "rates");

  // Demo shipping methods (prices are placeholders, not carrier quotes)
  const zones = must(await db.from("shipping_zones").select("id, code"), "zones");
  const demoRates = { XK: [500, 1, 2], AL: [1500, 2, 4], EU: [3500, 3, 6], CH: [4500, 3, 6], GB: [4500, 3, 7], US: [5500, 4, 8], CA: [5500, 4, 9], ROW: [6500, 5, 12] };
  for (const z of zones) {
    const [p, mn, mx] = demoRates[z.code] ?? [6500, 5, 12];
    must(await db.from("shipping_methods").upsert({
      zone_id: z.id, code: "express", carrier: z.code === "XK" ? "manual" : "dhl",
      name: { en: z.code === "XK" ? "Courier (demo rate)" : "DHL Express (demo rate)", sq: z.code === "XK" ? "Postier (tarifë demo)" : "DHL Express (tarifë demo)" },
      price_cents: p, free_over_cents: z.code === "XK" ? 50000 : null, min_delivery_days: mn, max_delivery_days: mx, is_active: true,
    }, { onConflict: "zone_id,code" }), `method ${z.code}`);
  }
  // Demo tax rules so checkout can quote (must be reviewed by an accountant before launch)
  must(await db.from("tax_rules").upsert([
    { code: "DEMO-XK", name: "DEMO Kosovo domestic VAT (review!)", scope: "domestic", countries: ["XK"], is_fallback: false, incoterm: "DDP", vat_rate_percent: 18, prices_include_vat: true, is_active: true },
    { code: "DEMO-EXPORT", name: "DEMO export, DAP — customer pays import charges (review!)", scope: "export", countries: [], is_fallback: true, incoterm: "DAP", vat_rate_percent: null, prices_include_vat: false, is_active: true },
  ], { onConflict: "code" }), "tax rules");

  // Payment methods: card (routed to the local TEST gateway in development) + Western Union demo
  must(await db.from("payment_methods").update({ is_enabled: true }).eq("code", "card"), "card");
  must(await db.from("payment_methods").update({
    is_enabled: true,
    instructions: { en: "_Demo instructions._ Send the exact amount to the receiver named in Admin → Payments → Methods, using the order number as the reference.", sq: "_Udhëzime demo._ Dërgoni shumën e saktë te marrësi i caktuar në Admin → Pagesat → Metodat, me numrin e porosisë si referencë." },
  }).eq("code", "western_union"), "western union");

  // Collections
  const collDefs = [
    { slug: "the-atelier-edit", name: { en: "The Atelier Edit", sq: "Përzgjedhja e Atelies" }, description: { en: "Our most requested made-to-order pieces.", sq: "Krijimet tona më të kërkuara sipas porosisë." }, dress: "#d8c29e", sil: "gown" },
    { slug: "noir", name: { en: "Noir", sq: "Noir" }, description: { en: "Midnight tones for after dark.", sq: "Ngjyra të errëta për mbrëmje." }, dress: "#1f1c1a", sil: "column" },
  ];
  const collections = {};
  for (const c of collDefs) {
    const img = await uploadImage("site-content", "collections", gownSvg({ w: 1600, h: 1200, dress: c.dress, bgTop: "#efe6da", bgBottom: "#d8c8b3", silhouette: c.sil, zoom: 0.75 }), [800, 1600]);
    const row = must(await db.from("collections").upsert({ slug: c.slug, name: c.name, description: c.description, image_path: img.storage_path, is_featured: true, is_active: true }, { onConflict: "slug" }).select("id").single(), `collection ${c.slug}`);
    collections[c.slug] = row.id;
  }
  // Category images
  const cats = must(await db.from("categories").select("id, slug"), "categories");
  const catLook = { "evening-dresses": ["#5d1f2b", "mermaid"], "luxury-gowns": ["#d8c29e", "gown"], "cocktail-dresses": ["#1f1c1a", "cocktail"] };
  for (const c of cats) {
    const [dress, sil] = catLook[c.slug] ?? ["#d8c29e", "gown"];
    const img = await uploadImage("site-content", "categories", gownSvg({ dress, bgTop: "#ece3d7", bgBottom: "#cdbca7", silhouette: sil, zoom: 1.05 }), [800, 1200]);
    must(await db.from("categories").update({ image_path: img.storage_path }).eq("id", c.id), `category ${c.slug}`);
  }
  // Size guide
  const sg = must(await db.from("size_guides").insert({ name: "DEMO standard sizes", content: {
    en: "_Demo size guide — replace with your measurements._\n\n| Size | Bust (cm) | Waist (cm) | Hips (cm) |\n|---|---|---|---|\n| XS | 80 | 62 | 88 |\n| S | 84 | 66 | 92 |\n| M | 88 | 70 | 96 |\n| L | 94 | 76 | 102 |\n| XL | 100 | 82 | 108 |",
    sq: "_Udhëzues demo i masave — zëvendësojeni me masat tuaja._\n\n| Masa | Gjoksi (cm) | Beli (cm) | Vithet (cm) |\n|---|---|---|---|\n| XS | 80 | 62 | 88 |\n| S | 84 | 66 | 92 |\n| M | 88 | 70 | 96 |\n| L | 94 | 76 | 102 |\n| XL | 100 | 82 | 108 |",
  } }).select("id").single(), "size guide");

  const loc = must(await db.from("inventory_locations").select("id").limit(1).single(), "location");
  const catId = Object.fromEntries(cats.map((c) => [c.slug, c.id]));
  const featured = [];
  let n = 0;
  for (const p of PRODUCTS) {
    n++;
    const sku = `DEMO-${String(n).padStart(3, "0")}`;
    const existing = must(await db.from("products").select("id").eq("slug", p.slug).maybeSingle(), "lookup");
    if (existing) { console.log(`  ${p.slug} exists, skipping`); continue; }
    const prod = must(await db.from("products").insert({
      slug: p.slug, sku, name: { en: p.name[0], sq: p.name[1] }, description: DESC, category_id: catId[p.cat], fulfilment_type: p.ff, status: "published",
      price_cents: p.price, sale_price_cents: p.sale,
      fabric: { en: "Silk satin (demo)", sq: "Saten mëndafshi (demo)" }, care: { en: "Dry clean only.", sq: "Vetëm pastrim kimik." },
      measurements: { en: "Model is 176 cm and wears size S (demo).", sq: "Modelja është 176 cm dhe vesh masën S (demo)." },
      size_guide_id: sg.id, weight_grams: 1800, country_of_manufacture: "XK", hs_code: "620442",
      dispatch_days_min: p.ff === "ready_to_ship" ? 2 : null, dispatch_days_max: p.ff === "ready_to_ship" ? 4 : null,
      production_days_min: p.ff === "made_to_order" ? 15 : null, production_days_max: p.ff === "made_to_order" ? 20 : null, production_units: 1,
      allows_custom_measurements: p.ff === "made_to_order", is_featured: p.featured, is_bestseller: p.best, is_new_arrival: p.nw, sort_order: n,
    }).select("id").single(), `product ${p.slug}`);
    if (p.featured) featured.push(prod.id);
    for (const cs of p.coll) must(await db.from("product_collections").insert({ product_id: prod.id, collection_id: collections[cs] }), "product_collections");

    // Images: 3 per colour (full, mirrored, detail)
    let order = 0;
    for (const [ci, [color, hexv]] of p.colors.entries()) {
      const bg = BG[(n + ci) % BG.length];
      const shots = [
        { zoom: 1, flip: false }, { zoom: 1, flip: true, dx: 10 }, { zoom: 2.1, flip: false, dx: 0 },
      ];
      for (const s of (ci === 0 ? shots : shots.slice(0, 1))) {
        const img = await uploadImage("product-images", `products/${prod.id}`, gownSvg({ dress: hexv, bgTop: bg[0], bgBottom: bg[1], silhouette: p.sil, ...s }), [640, 1280]);
        must(await db.from("product_images").insert({ product_id: prod.id, ...img, alt: { en: `${p.name[0]} in ${color} (demo image)`, sq: `${p.name[1]} – ${color} (imazh demo)` }, color, sort_order: order++ }), "image");
      }
    }
    // Variants + stock
    let vs = 0;
    for (const [color, hexv] of p.colors) {
      for (const size of SIZES) {
        const v = must(await db.from("product_variants").insert({ product_id: prod.id, sku: `${sku}-${color.slice(0, 3).toUpperCase()}-${size}`, size, color, color_hex: hexv, is_active: true, sort_order: vs++ }).select("id").single(), "variant");
        if (p.ff === "ready_to_ship") {
          const qty = (size === "XL" ? 0 : size === "M" ? 2 : 4) + (n % 2);
          if (qty > 0) must(await db.rpc("rb_adjust_inventory", { p_variant: v.id, p_location: loc.id, p_change: qty, p_reason: "initial_stock", p_note: "demo seed", p_actor: null, p_actor_label: "seed-demo" }), "stock");
        }
      }
    }
    console.log(`  + ${p.slug}`);
  }
  if (featured.length) must(await db.from("content_blocks").upsert({ key: "home.featured_product_ids", value: featured }), "featured");

  // Hero images (desktop + mobile)
  const hero = await uploadImage("site-content", "home", gownSvg({ w: 2400, h: 1350, dress: "#d8c29e", bgTop: "#2a2622", bgBottom: "#14110f", silhouette: "gown", zoom: 0.8, dx: 600 }), [1280, 2400]);
  const heroM = await uploadImage("site-content", "home", gownSvg({ w: 1080, h: 1600, dress: "#d8c29e", bgTop: "#2a2622", bgBottom: "#14110f", silhouette: "gown", zoom: 0.9 }), [1080]);
  const heroRow = must(await db.from("content_blocks").select("value").eq("key", "home.hero").single(), "hero");
  must(await db.from("content_blocks").update({ value: { ...heroRow.value, image_path: hero.storage_path, mobile_image_path: heroM.storage_path } }).eq("key", "home.hero"), "hero update");

  // Approved demo reviews
  const prods = must(await db.from("products").select("id, slug").like("sku", "DEMO-%"), "products");
  const reviewTexts = [
    ["Amelia (demo)", "GB", 5, "Breathtaking", "Demo review — the fit was perfect and the fabric feels incredible."],
    ["Elira (demo)", "XK", 5, "Perfekt", "Recension demo — punim i shkëlqyer dhe dërgesë e shpejtë."],
    ["Sofia (demo)", "DE", 4, "Beautiful gown", "Demo review — stunning colour, slightly long for me but the atelier adjusted it."],
  ];
  for (const [i, p] of prods.slice(0, 4).entries()) {
    for (const [a, c, r, t, b] of reviewTexts.slice(0, 2 + (i % 2))) {
      must(await db.from("reviews").insert({ product_id: p.id, author_name: a, country: c, rating: r, title: t, body: b, status: "approved", is_featured: i < 2 }), "review");
    }
  }

  // Demo FAQ
  must(await db.from("faqs").insert([
    { question: { en: "Do you ship worldwide?", sq: "A dërgoni në mbarë botën?" }, answer: { en: "_Demo answer._ Yes — shipping options and costs for your country are shown at checkout.", sq: "_Përgjigje demo._ Po — opsionet dhe kostot e dërgesës shfaqen në arkë." }, sort_order: 1, is_active: true },
    { question: { en: "What does made to order mean?", sq: "Çfarë do të thotë sipas porosisë?" }, answer: { en: "_Demo answer._ Your dress is cut and sewn for you after your order; the estimated dispatch date is shown on each product.", sq: "_Përgjigje demo._ Fustani juaj qepet pas porosisë; data e pritshme e dërgesës shfaqet te çdo produkt." }, sort_order: 2, is_active: true },
  ]), "faqs");

  // Demo admin user
  const email = "admin@demo.local";
  // Hosted test sites get a strong random password, shown once below.
  const password = target.remote ? randomBytes(15).toString("base64url") : "demo-admin-password";
  const list = must(await db.auth.admin.listUsers(), "list users");
  let user = list.users.find((u) => u.email === email);
  if (!user) user = must(await db.auth.admin.createUser({ email, password, email_confirm: true }), "create admin").user;
  else if (target.remote) must(await db.auth.admin.updateUserById(user.id, { password }), "reset admin password");
  must(await db.from("admin_users").upsert({ user_id: user.id, email, full_name: "Demo Admin", role: "super_admin", is_active: true }), "admin_users");

  if (!target.remote) console.log(`Done. Demo admin: ${email} / ${password} (local only)`);
  else console.log(`Done. Test-site admin: ${email}\nPassword (shown once, store it safely): ${password}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
