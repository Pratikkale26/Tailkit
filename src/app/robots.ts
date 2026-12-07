import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// The Wrapped card image stays crawlable so X and other sites can show it in link previews.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/", "/api/wrapped-card"], disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
