"use client";

import { usePathname } from "next/navigation";
import { localeOf, stripLocale } from "@/lib/i18n";

const namesEn: Record<string, string> = {
  "/": "Alpentic",
  "/web-ia": "Offers",
  "/diagnostic": "Diagnostic",
  "/projets": "Work",
  "/commander": "Express website",
  "/compte": "Account",
  "/cgv": "Terms",
  "/automatisation-ia-savoie": "Savoie",
};

const names: Record<string, string> = {
  "/": "Alpentic",
  "/web-ia": "Offres",
  "/diagnostic": "Diagnostic",
  "/projets": "Projets",
  "/design-system": "Design system",
  "/identite": "Identité",
  "/commander": "Site express",
  "/compte": "Espace client",
  "/admin": "Admin",
  "/cgv": "CGV",
  "/automatisation-ia-savoie": "Savoie",
};

// Rejoué à chaque changement de page : un rideau encre se lève avec le nom de la page
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const path = stripLocale(pathname);
  const label = (localeOf(pathname) === "en" ? namesEn[path] : undefined) ?? names[path] ?? "Alpentic";
  return (
    <>
      <div aria-hidden className="curtain flex items-center justify-center">
        <p className="curtain-label flex items-center gap-4 font-serif text-[clamp(2.5rem,6vw,5rem)] font-light tracking-[-0.03em]">
          <span className="h-3 w-3 rounded-full bg-signal" />
          {label}
        </p>
      </div>
      {children}
    </>
  );
}
