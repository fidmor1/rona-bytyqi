#!/usr/bin/env node
/**
 * LOCAL TEST — sets a video file as the homepage hero background.
 * The same thing can be done in Admin → Content → Homepage → Background video.
 * Refuses to run against anything other than a local Supabase instance.
 *
 *   node scripts/seed-hero-video.mjs path/to/video.mp4 [path/to/poster.jpg]
 *   node scripts/seed-hero-video.mjs --remove
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url ?? "")) { console.error(`Refusing to change a non-local database (${url}).`); process.exit(1); }
const db = createClient(url, key, { auth: { persistSession: false } });
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

const arg = process.argv[2];
if (!arg) { console.error("Usage: node scripts/seed-hero-video.mjs <video.mp4|video.webm> | --remove"); process.exit(1); }
const row = must(await db.from("content_blocks").select("value").eq("key", "home.hero").single(), "hero");
let video_path = null;
let video_poster_path = null;
if (arg !== "--remove") {
  const buf = readFileSync(arg);
  const kind = buf.toString("ascii", 4, 8) === "ftyp" ? "mp4" : buf.readUInt32BE(0) === 0x1a45dfa3 ? "webm" : null;
  if (!kind) throw new Error("Only MP4 or WebM files can be used.");
  if (buf.byteLength > 25 * 1024 * 1024) throw new Error("Video is larger than 25 MB.");
  video_path = `hero/${randomUUID()}.${kind}`;
  must(await db.storage.from("site-media").upload(video_path, buf, { contentType: `video/${kind}` }), "upload");
  if (process.argv[3]) {
    // Poster: shown while the video loads and to visitors who prefer reduced motion.
    const webp = await sharp(process.argv[3]).rotate().resize({ width: 1080, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    video_poster_path = `home/${randomUUID()}-poster.webp`;
    must(await db.storage.from("site-content").upload(video_poster_path, webp, { contentType: "image/webp" }), "poster upload");
  }
}
if (row.value?.video_path) await db.storage.from("site-media").remove([row.value.video_path]);
if (row.value?.video_poster_path) await db.storage.from("site-content").remove([row.value.video_poster_path]);
must(await db.from("content_blocks").update({ value: { ...row.value, video_path, video_poster_path } }).eq("key", "home.hero"), "hero update");
console.log(video_path ? `Hero video set: ${video_path}` : "Hero video removed.");
