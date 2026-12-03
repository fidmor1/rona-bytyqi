import "server-only";
import { randomUUID } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { svc as createServiceClient } from "@/lib/admin/a-db";

/**
 * Image pipeline for admin uploads.
 *  - the file type is verified by decoding it (never trusted from the name),
 *  - EXIF orientation is applied and all metadata (GPS, camera) stripped,
 *  - WebP renditions are generated without upscaling, plus a tiny blur placeholder.
 */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const ACCEPTED = new Set(["jpeg", "png", "webp", "heif", "avif", "tiff"]);
export const PRODUCT_WIDTHS = [640, 1280, 2048];

export class ImageError extends Error {}

export interface ProcessedImage {
  width: number;
  height: number;
  blurDataUrl: string;
  renditions: { width: number; buffer: Buffer }[];
}

export async function processImage(input: Buffer, widths: number[], quality = 82): Promise<ProcessedImage> {
  if (input.byteLength > MAX_IMAGE_BYTES) throw new ImageError("Image is larger than 25 MB.");
  let meta: Metadata;
  try {
    meta = await sharp(input, { failOn: "error" }).metadata();
  } catch {
    throw new ImageError("This file is not a supported image (use JPEG, PNG, WebP, AVIF or HEIC).");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) {
    throw new ImageError(`Unsupported image format (${meta.format ?? "unknown"}). Use JPEG, PNG, WebP, AVIF or HEIC.`);
  }
  // .rotate() applies EXIF orientation; sharp drops metadata unless withMetadata() is called.
  const base = sharp(input, { failOn: "error" }).rotate();
  const { info } = await base.clone().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  if (width < 200 || height < 200) throw new ImageError("Image is too small (minimum 200×200 pixels).");

  const targets = [...new Set(widths.map((w) => Math.min(w, width)))].sort((a, b) => a - b);
  const renditions = await Promise.all(
    targets.map(async (w) => ({
      width: w,
      buffer: await base.clone().resize({ width: w, withoutEnlargement: true }).webp({ quality, effort: 5, smartSubsample: true }).toBuffer(),
    })),
  );
  const blur = await base.clone().resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  return {
    width,
    height,
    blurDataUrl: `data:image/webp;base64,${blur.toString("base64")}`,
    renditions,
  };
}

async function uploadRenditions(bucket: string, prefix: string, processed: ProcessedImage) {
  const db = createServiceClient();
  const id = randomUUID();
  const map: Record<string, string> = {};
  for (const r of processed.renditions) {
    const path = `${prefix}/${id}-${r.width}.webp`;
    const { error } = await db.storage.from(bucket).upload(path, r.buffer, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) {
      await db.storage.from(bucket).remove(Object.values(map));
      throw new ImageError(`Upload failed: ${error.message}`);
    }
    map[String(r.width)] = path;
  }
  const largest = processed.renditions[processed.renditions.length - 1];
  return { renditions: map, storagePath: map[String(largest.width)] };
}

/** Processes and stores one product photo; inserts the product_images row. */
export async function addProductImage(productId: string, file: File, opts: { color?: string | null; sortOrder: number; alt?: Record<string, string> }) {
  const processed = await processImage(Buffer.from(await file.arrayBuffer()), PRODUCT_WIDTHS);
  const { renditions, storagePath } = await uploadRenditions("product-images", `products/${productId}`, processed);
  const db = createServiceClient();
  const { data, error } = await db.from("product_images").insert({
    product_id: productId,
    storage_path: storagePath,
    renditions,
    alt: opts.alt ?? {},
    color: opts.color ?? null,
    width: processed.width,
    height: processed.height,
    blur_data_url: processed.blurDataUrl,
    sort_order: opts.sortOrder,
  }).select("id").single();
  if (error) {
    await db.storage.from("product-images").remove(Object.values(renditions));
    throw new ImageError(error.message);
  }
  return data.id as string;
}

export async function deleteProductImageFiles(img: { storage_path: string; renditions: Record<string, string> | null }) {
  const paths = new Set([img.storage_path, ...Object.values(img.renditions ?? {})]);
  await createServiceClient().storage.from("product-images").remove([...paths]);
}

/** Copies a product image's files to a new product (used by Duplicate). */
export async function copyProductImageFiles(img: { storage_path: string; renditions: Record<string, string> | null }, toProductId: string) {
  const db = createServiceClient();
  const id = randomUUID();
  const map: Record<string, string> = {};
  const entries = Object.entries(img.renditions ?? {});
  if (entries.length === 0) entries.push(["main", img.storage_path]);
  for (const [w, from] of entries) {
    const to = `products/${toProductId}/${id}-${w}.webp`;
    const { error } = await db.storage.from("product-images").copy(from, to);
    if (error) throw new ImageError(`Copy failed: ${error.message}`);
    map[w] = to;
  }
  const largest = Object.keys(map).filter((k) => k !== "main").map(Number).sort((a, b) => b - a)[0];
  return { renditions: map, storagePath: largest ? map[String(largest)] : map.main };
}

/** Site imagery (hero, banners, categories) in the public site-content bucket. Returns the largest path. */
export async function uploadSiteImage(file: File, folder: string): Promise<{ path: string; renditions: Record<string, string>; width: number; height: number }> {
  const processed = await processImage(Buffer.from(await file.arrayBuffer()), [1200, 2400], 84);
  const { renditions, storagePath } = await uploadRenditions("site-content", folder, processed);
  return { path: storagePath, renditions, width: processed.width, height: processed.height };
}

export async function removeSiteImage(path: string | null | undefined) {
  if (!path) return;
  // Remove every rendition sharing the same id prefix.
  const prefix = path.replace(/-\d+\.webp$/, "");
  const folder = prefix.slice(0, prefix.lastIndexOf("/"));
  const db = createServiceClient();
  const { data } = await db.storage.from("site-content").list(folder);
  const id = prefix.slice(prefix.lastIndexOf("/") + 1);
  const files = (data ?? []).filter((f) => f.name.startsWith(id)).map((f) => `${folder}/${f.name}`);
  if (files.length) await db.storage.from("site-content").remove(files);
}
