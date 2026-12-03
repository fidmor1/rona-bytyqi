import { publicEnv } from "@/lib/env";
import type { ProductImage } from "@/lib/types";

/** Public URL of a file in a public Supabase Storage bucket (safe on client and server). */
export function storageUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path) || path.startsWith("/")) return path;
  return `${publicEnv.supabaseUrl}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Picks the smallest rendition at least `width` wide (renditions are pre-optimised WebP). */
export function productImageUrl(img: Pick<ProductImage, "storage_path" | "renditions"> | null | undefined, width = 1280): string | null {
  if (!img) return null;
  const sizes = Object.keys(img.renditions ?? {}).map(Number).filter(Boolean).sort((a, b) => a - b);
  const pick = sizes.find((s) => s >= width) ?? sizes[sizes.length - 1];
  return storageUrl("product-images", pick ? img.renditions[String(pick)] : img.storage_path);
}
