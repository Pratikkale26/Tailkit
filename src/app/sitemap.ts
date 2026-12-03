import type { MetadataRoute } from "next";
import { TOOLS } from "@/tools/registry";
import { SITE_URL } from "@/lib/site";


export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    ...TOOLS.map((t) => ({ url: `${SITE_URL}/tools/${t.slug}`, changeFrequency: "weekly" as const, priority: t.featured ? 0.9 : 0.7 })),
  ];
}
