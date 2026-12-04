/**
 * Optional password gate for private test deployments.
 *
 * When SITE_ACCESS_PASSWORD is set, every page (shop and admin) asks for a
 * user name and password with the browser's built-in sign-in box before
 * anything is shown, and search engines are told not to index the site.
 * Leave it unset for the public launch.
 */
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
