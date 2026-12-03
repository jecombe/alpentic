// Langues du site. Le français garde les adresses sans préfixe (/web-ia), l'anglais vit sous /en.
// proxy.ts réécrit en interne /web-ia vers /fr/web-ia : les pages sont sous app/[lang].

export const locales = ["fr", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "fr";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export const isLocale = (v: string | undefined): v is Locale => !!v && (locales as readonly string[]).includes(v);

// Adresse d'une page dans une langue : lp("en", "/web-ia#ia") → "/en/web-ia#ia", lp("en", "/") → "/en"
export function lp(locale: Locale, path: string) {
  if (locale === defaultLocale || !path.startsWith("/")) return path;
  if (path === "/") return "/en";
  if (path.startsWith("/#")) return `/en${path.slice(1)}`;
  return `/en${path}`;
}

// Retire le préfixe de langue d'une adresse du navigateur : "/en/projets" → "/projets"
export function stripLocale(pathname: string) {
  if (pathname === "/en") return "/";
  return pathname.startsWith("/en/") ? pathname.slice(3) : pathname;
}

export const localeOf = (pathname: string): Locale => (pathname === "/en" || pathname.startsWith("/en/") ? "en" : "fr");

// Balises hreflang pour Google
export function alternates(path: string, locale: Locale) {
  return {
    canonical: lp(locale, path),
    languages: { fr: path, en: lp("en", path), "x-default": path },
  };
}
