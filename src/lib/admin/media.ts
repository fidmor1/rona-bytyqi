import "server-only";
import { randomUUID } from "node:crypto";
import { svc as createServiceClient } from "@/lib/admin/a-db";

/**
 * Background video uploads (homepage hero) in the public site-media bucket.
 * The type is checked from the file's own bytes, never from its name.
 */
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const BUCKET = "site-media";

export class VideoError extends Error {}

export function sniffVideo(buf: Buffer): "mp4" | "webm" | null {
  if (buf.length >= 12 && buf.toString("ascii", 4, 8) === "ftyp") return "mp4";
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return "webm";
  return null;
}

export async function uploadSiteVideo(file: File, folder: string): Promise<string> {
  if (file.size > MAX_VIDEO_BYTES) throw new VideoError("Video is larger than 25 MB. Export a shorter or smaller version (1920 px wide, 10–20 seconds).");
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffVideo(buf);
  if (!kind) throw new VideoError("Only MP4 or WebM videos can be used.");
  const path = `${folder}/${randomUUID()}.${kind}`;
  const { error } = await createServiceClient().storage.from(BUCKET).upload(path, buf, { contentType: `video/${kind}`, upsert: false });
  if (error) throw new VideoError("Video upload failed.");
  return path;
}

export async function removeSiteVideo(path: string | null | undefined) {
  if (!path) return;
  await createServiceClient().storage.from(BUCKET).remove([path]);
}
