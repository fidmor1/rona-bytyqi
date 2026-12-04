/**
 * Optional password gate for private test deployments.
 *
 * When SITE_ACCESS_PASSWORD is set, every page (shop and admin) asks for a
 * user name and password with the browser's built-in sign-in box before
 * anything is shown, and search engines are told not to index the site.
 * Leave it unset for the public launch.
 *
 * SITE_ACCESS_LINK_TOKEN (optional) adds a shareable link instead of the
 * sign-in box: opening any page with ?access=<token> stores the token in a
 * cookie, and that browser can then browse like a normal visitor. Change the
 * token to cut off everyone who used the old link.
 */
export const SITE_ACCESS_COOKIE = "rb_site_access";
export const SITE_ACCESS_PARAM = "access";

/** True when the value matches the shareable-link token (if one is set). */
export function isSiteAccessToken(value: string | null | undefined): boolean {
  const token = process.env.SITE_ACCESS_LINK_TOKEN;
  if (!token || token.length < 16 || !value) return false;
  return sameText(value, token);
}
export function siteAccessEnabled(): boolean {
  return !!process.env.SITE_ACCESS_PASSWORD;
}

function sameText(a: string, b: string): boolean {
  // Constant-time comparison (runs in the edge runtime, so no node:crypto).
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** True when the request carries the right credentials (or the gate is off). */
export function hasSiteAccess(authorization: string | null): boolean {
  const password = process.env.SITE_ACCESS_PASSWORD;
  if (!password) return true;
  const user = process.env.SITE_ACCESS_USER || "preview";
  if (!authorization?.startsWith("Basic ")) return false;
  let decoded = "";
  try { decoded = atob(authorization.slice(6).trim()); } catch { return false; }
  const i = decoded.indexOf(":");
  if (i < 0) return false;
  // Evaluate both comparisons so the timing does not reveal which part was wrong.
  const okUser = sameText(decoded.slice(0, i), user);
  const okPass = sameText(decoded.slice(i + 1), password);
  return okUser && okPass;
}
