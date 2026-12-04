// Référencement : adresse du site, pages publiques et fiche entreprise pour les moteurs de recherche.
import { EMAIL } from "@/lib/content";
import { lp, type Locale } from "@/lib/i18n";

export const SITE_URL = "https://alpentic.com";

// Pages publiques, dans les deux langues (le plan du site et les liens hreflang en dérivent)
export const PUBLIC_PAGES: { path: string; priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/web-ia", priority: 0.9, changeFrequency: "monthly" },
  { path: "/commander", priority: 0.9, changeFrequency: "monthly" },
  { path: "/automatisation-ia-savoie", priority: 0.8, changeFrequency: "monthly" },
  { path: "/diagnostic", priority: 0.7, changeFrequency: "monthly" },
  { path: "/projets", priority: 0.6, changeFrequency: "monthly" },
  { path: "/cgv", priority: 0.2, changeFrequency: "yearly" },
];

export const absolute = (locale: Locale, path: string) => `${SITE_URL}${lp(locale, path) === "/" ? "" : lp(locale, path)}`;

// Villes principales des deux Savoie, reprises sur la page locale et dans la fiche entreprise
export const SAVOIE_CITIES = [
  "Chambéry",
  "Aix-les-Bains",
  "Annecy",
  "Albertville",
  "Saint-Jean-de-Maurienne",
  "Moûtiers",
  "Thonon-les-Bains",
  "Annemasse",
  "Cluses",
  "Sallanches",
  "Chamonix-Mont-Blanc",
  "Bourg-Saint-Maurice",
];

const DESCRIPTION = {
  fr: "Automatisation des tâches répétitives et sites web en ligne en 7 jours. Studio basé en Savoie, disponible à distance pour les entreprises en France et à l'étranger.",
  en: "Automation of repetitive tasks and websites live in 7 days. Studio based in Savoie, France, working remotely with businesses in France and abroad.",
};

// Fiche entreprise (schema.org) : l'adresse ancre le studio en Savoie, la zone servie va au-delà
export function organizationJsonLd(locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${SITE_URL}/#alpentic`,
    name: "Alpentic",
    url: absolute(locale, "/"),
    logo: `${SITE_URL}/brand/logo.png`,
    image: `${SITE_URL}/opengraph-image.png`,
    email: EMAIL,
    description: DESCRIPTION[locale],
    inLanguage: locale,
    address: {
      "@type": "PostalAddress",
      addressLocality: "Bourg-Saint-Maurice",
      postalCode: "73700",
      addressRegion: "Savoie",
      addressCountry: "FR",
    },
    // Savoie et Haute-Savoie d'abord (villes principales), puis la France entière
    areaServed: [
      { "@type": "AdministrativeArea", name: "Savoie" },
      { "@type": "AdministrativeArea", name: "Haute-Savoie" },
      ...SAVOIE_CITIES.map((name) => ({ "@type": "City", name })),
      { "@type": "Country", name: "France" },
    ],
    knowsAbout: locale === "en" ? ["Business automation", "AI automation", "Website design", "Express websites"] : ["Automatisation", "Automatisation IA", "Création de sites web", "Site web express"],
    founder: { "@type": "Person", name: "Jérémy" },
    priceRange: "€€",
  };
}

// Sérialisation sûre pour une balise <script type="application/ld+json">
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
