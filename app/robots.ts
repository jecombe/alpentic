import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// Les pages privées (espace client, admin) et les routes techniques ne sont pas indexées
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/compte", "/en/compte", "/design-system", "/en/design-system", "/identite", "/en/identite"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
