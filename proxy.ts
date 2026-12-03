import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE } from "@/lib/i18n";

// Français sans préfixe (/web-ia → réécrit en interne vers /fr/web-ia), anglais sous /en.
// Premier passage sur l'accueil : un navigateur qui n'est pas en français part sur /en,
// sauf si le visiteur a déjà choisi sa langue (cookie posé par le sélecteur FR / EN).

function prefersEnglish(req: NextRequest) {
  const first = req.headers.get("accept-language")?.split(",")[0]?.trim().toLowerCase();
  return !!first && !first.startsWith("fr");
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === "/en" || pathname.startsWith("/en/")) return NextResponse.next();

  // /fr/… n'est pas une adresse publique : on renvoie vers la version sans préfixe
  if (pathname === "/fr" || pathname.startsWith("/fr/")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }

  if (pathname === "/" && !req.cookies.has(LOCALE_COOKIE) && prefersEnglish(req)) {
    const url = req.nextUrl.clone();
    url.pathname = "/en";
    return NextResponse.redirect(url, 307);
  }

  const url = req.nextUrl.clone();
  url.pathname = `/fr${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Ni l'API, ni les fichiers internes, ni les fichiers statiques (favicon, images, icônes…)
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
