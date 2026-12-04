import type { MetadataRoute } from "next";
import { absolute, PUBLIC_PAGES } from "@/lib/seo";

// Plan du site : chaque page publique en français et en anglais, reliées entre elles (hreflang)
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.flatMap(({ path, priority, changeFrequency }) =>
    (["fr", "en"] as const).map((locale) => ({
      url: absolute(locale, path),
      changeFrequency,
      priority: locale === "fr" ? priority : Math.round(priority * 0.9 * 10) / 10,
      alternates: { languages: { fr: absolute("fr", path), en: absolute("en", path), "x-default": absolute("fr", path) } },
    })),
  );
}
