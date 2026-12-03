import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";

/**
 * Guest order-access tokens. Deterministic HMAC of the order id with a server
 * secret, so links in e-mails can be regenerated; only the hash is stored.
 * Rotating ORDER_TOKEN_SECRET invalidates all existing guest links.
 */
export function orderAccessToken(orderId: string): string {
  return createHmac("sha256", serverEnv.orderTokenSecret).update(`order:${orderId}`).digest("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function verifyOrderAccessToken(orderId: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(orderAccessToken(orderId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
