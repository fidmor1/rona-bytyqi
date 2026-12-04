import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";
import { siteAccessEnabled } from "@/lib/site-access";

export default function robots(): MetadataRoute.Robots {
  // Private test deployments stay out of search engines entirely.
  if (siteAccessEnabled()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/*/checkout", "/*/cart", "/*/account", "/*/order/"] }],
    sitemap: `${publicEnv.siteUrl}/sitemap.xml`,
  };
}
