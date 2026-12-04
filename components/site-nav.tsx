"use client";

import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import LocalTime from "@/components/local-time";
import { EMAIL } from "@/lib/content";
import { LOCALE_COOKIE, lp, stripLocale, type Locale } from "@/lib/i18n";

const T = {
  fr: {
    links: [
      { href: "/", label: "Accueil" },
      { href: "/commander", label: "Créer mon site" },
      { href: "/web-ia", label: "Offres" },
      { href: "/diagnostic", label: "Diagnostic" },
      { href: "/projets", label: "Projets" },
      { href: "/compte", label: "Espace client" },
    ],
    contact: "Contact",
    main: "Navigation principale",
    open: "Ouvrir le menu",
    close: "Fermer le menu",
    nav: "Navigation",
    write: "Écrire",
    based: "Basé en Savoie",
    basedShort: "Basé en Savoie",
    basedPlace: "Disponible à distance",
    switchTo: "English",
    switchLabel: "Read this page in English",
  },
  en: {
    links: [
      { href: "/", label: "Home" },
      { href: "/commander", label: "Get a website" },
      { href: "/web-ia", label: "Offers" },
      { href: "/diagnostic", label: "Diagnostic" },
      { href: "/projets", label: "Work" },
      { href: "/compte", label: "Account" },
    ],
    contact: "Contact",
    main: "Main navigation",
    open: "Open menu",
    close: "Close menu",
    nav: "Navigation",
    write: "Email",
    based: "Based in Savoie, France",
    basedShort: "Based in Savoie",
    basedPlace: "Available remotely",
    switchTo: "Français",
    switchLabel: "Lire cette page en français",
  },
};

// Lien vers la même page dans l'autre langue ; le choix est mémorisé pour les visites suivantes
function LangSwitch({ locale, path, className = "", tabIndex }: { locale: Locale; path: string; className?: string; tabIndex?: number }) {
  const other: Locale = locale === "fr" ? "en" : "fr";
  return (
    <Link
      href={lp(other, path)}
      hrefLang={other}
      lang={other}
      tabIndex={tabIndex}
      aria-label={T[locale].switchLabel}
      onClick={() => (document.cookie = `${LOCALE_COOKIE}=${other}; path=/; max-age=31536000; samesite=lax`)}
      className={className}
    >
      <span aria-hidden className={locale === "fr" ? "opacity-100" : "opacity-50"}>FR</span>
      <span aria-hidden className="opacity-50"> / </span>
      <span aria-hidden className={locale === "en" ? "opacity-100" : "opacity-50"}>EN</span>
    </Link>
  );
}

// Texte qui roule vers le haut au survol du parent (.group)
function Roll({ children }: { children: string }) {
  return (
    <span className="roll">
      <span>{children}</span>
      <span aria-hidden>{children}</span>
    </span>
  );
}

// Bord gauche du panneau : courbe au départ, qui se redresse à l'ouverture
const CURVE_OPEN = "M100 0 L100 1000 L100 1000 Q100 500 100 0 Z";
const CURVE_BENT = "M100 0 L100 1000 L100 1000 Q0 500 100 0 Z";

export default function SiteNav({ locale }: { locale: Locale }) {
  const t = T[locale];
  const pathname = usePathname();
  const path = stripLocale(pathname);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const curveRef = useRef<SVGPathElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const first = useRef(true);

  // Le bouton rond apparaît dès qu'on quitte le haut de page
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 140);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ouverture / fermeture du panneau
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (first.current) {
      first.current = false;
      gsap.set(panel, { xPercent: 100 });
      return;
    }
    const items = panel.querySelectorAll("[data-menu-item]");
    const tl = gsap.timeline();
    if (open) {
      tl.set(panel, { visibility: "visible" })
        .to(panel, { xPercent: 0, duration: 0.9, ease: "power4.inOut" })
        .fromTo(curveRef.current, { attr: { d: CURVE_BENT } }, { attr: { d: CURVE_OPEN }, duration: 0.9, ease: "power3.out" }, 0)
        .fromTo(items, { x: 80, opacity: 0 }, { x: 0, opacity: 1, duration: 0.9, ease: "power3.out", stagger: 0.06 }, 0.25);
    } else {
      tl.to(curveRef.current, { attr: { d: CURVE_BENT }, duration: 0.6, ease: "power2.in" }, 0)
        .to(panel, { xPercent: 100, duration: 0.7, ease: "power4.inOut" }, 0)
        .set(panel, { visibility: "hidden" });
    }
    return () => {
      tl.kill();
    };
  }, [open]);

  // Bouton aimanté
  useEffect(() => {
    const btn = btnRef.current;
    if (!btn || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      const r = btn.getBoundingClientRect();
      gsap.to(btn, { x: (e.clientX - r.left - r.width / 2) * 0.4, y: (e.clientY - r.top - r.height / 2) * 0.4, duration: 0.5, ease: "power3" });
    };
    const leave = () => gsap.to(btn, { x: 0, y: 0, duration: 1, ease: "elastic.out(1, 0.35)" });
    btn.addEventListener("pointermove", move);
    btn.addEventListener("pointerleave", leave);
    return () => {
      btn.removeEventListener("pointermove", move);
      btn.removeEventListener("pointerleave", leave);
    };
  }, []);

  const showButton = scrolled || open;

  return (
    <>
      {/* Barre du haut : défile avec la page */}
      <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-[var(--gutter)] py-6 text-[0.95rem] text-white mix-blend-difference">
        <Link href={lp(locale, "/")} className="group flex items-center gap-2">
          {/* Symbole en version mono : sous mix-blend-difference, l'ambre virerait au bleu */}
          <LogoMark mono className="h-[1.35em] w-auto transition-transform duration-700 ease-[var(--ease-out)] group-hover:-translate-y-0.5" />
          {/* Les deux libellés partagent la même case : la largeur suit le plus long, rien n'est coupé */}
          <span className="inline-grid overflow-hidden">
            <span className="[grid-area:1/1] transition-transform duration-500 ease-[var(--ease-out)] group-hover:-translate-y-full">Alpentic</span>
            <span aria-hidden className="[grid-area:1/1] translate-y-full whitespace-nowrap transition-transform duration-500 ease-[var(--ease-out)] group-hover:translate-y-0">
              {t.basedShort}
            </span>
          </span>
        </Link>

        <nav aria-label={t.main} className="hidden md:block">
          <ul className="flex items-center gap-7">
            {t.links.slice(1).map((l) => {
              const active = path === l.href;
              return (
                <li key={l.href}>
                  <Link href={lp(locale, l.href)} aria-current={active ? "page" : undefined} className="group relative flex flex-col items-center">
                    <Roll>{l.label}</Roll>
                    <span className={`absolute -bottom-2.5 h-1.5 w-1.5 rounded-full bg-current transition-transform duration-300 ${active ? "scale-100" : "scale-0 group-hover:scale-100"}`} />
                  </Link>
                </li>
              );
            })}
            <li>
              <a href="#contact" className="group relative flex flex-col items-center">
                <Roll>{t.contact}</Roll>
                <span className="absolute -bottom-2.5 h-1.5 w-1.5 scale-0 rounded-full bg-current transition-transform duration-300 group-hover:scale-100" />
              </a>
            </li>
            <li>
              <LangSwitch locale={locale} path={path} className="tabular-nums transition-opacity hover:opacity-80" />
            </li>
          </ul>
        </nav>
      </header>

      {/* Bouton rond flottant (toujours visible sur mobile) */}
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="menu-panel"
        aria-label={open ? t.close : t.open}
        className={`fixed right-[var(--gutter)] top-4 z-[56] flex h-14 w-14 items-center justify-center rounded-full ring-1 ring-chalk/15 transition-[scale,background-color] duration-500 ease-[var(--ease-out)] sm:h-[4.5rem] sm:w-[4.5rem] ${
          open ? "bg-signal" : "bg-ink"
        } ${showButton ? "scale-100" : "scale-100 md:scale-0"}`}
      >
        <span className="relative block h-3 w-6">
          <span className={`absolute left-0 h-px w-full transition-all duration-500 ${open ? "top-1/2 rotate-45 bg-ink" : "top-0 bg-chalk"}`} />
          <span className={`absolute left-0 h-px w-full transition-all duration-500 ${open ? "top-1/2 -rotate-45 bg-ink" : "top-full bg-chalk"}`} />
        </span>
      </button>

      {/* Voile sur la page */}
      <div
        aria-hidden
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-[54] bg-ink/40 transition-opacity duration-700 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />

      {/* Panneau */}
      <div
        ref={panelRef}
        id="menu-panel"
        data-lenis-prevent
        aria-hidden={!open}
        style={{ visibility: "hidden" }}
        className="fixed inset-y-0 right-0 z-[55] w-full bg-ink text-chalk sm:w-[min(34rem,100vw)]"
      >
        <svg aria-hidden viewBox="0 0 100 1000" preserveAspectRatio="none" className="absolute inset-y-0 right-full hidden h-full w-24 fill-ink sm:block">
          <path ref={curveRef} d={CURVE_BENT} />
        </svg>

        <div className="flex h-full flex-col justify-between overflow-y-auto px-8 pb-8 pt-28 sm:px-14">
          <div>
            <p data-menu-item className="t-label border-b border-chalk/20 pb-4 text-chalk/50">
              {t.nav}
            </p>
            <ul className="mt-8 space-y-1">
              {t.links.map((l) => {
                const active = path === l.href;
                return (
                  <li key={l.href} data-menu-item>
                    <Link
                      href={lp(locale, l.href)}
                      onClick={() => setOpen(false)}
                      tabIndex={open ? 0 : -1}
                      className="group flex items-center gap-5 py-1 font-serif text-[clamp(2.4rem,5.4vw,3.8rem)] leading-[1.08] tracking-[-0.03em]"
                    >
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full bg-chalk transition-transform duration-300 ${active ? "scale-100" : "scale-0 group-hover:scale-100"}`} />
                      <span className="transition-transform duration-500 ease-[var(--ease-out)] group-hover:translate-x-2">{l.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p data-menu-item className="mt-8">
              <LangSwitch locale={locale} path={path} tabIndex={open ? 0 : -1} className="t-label inline-flex rounded-full border border-chalk/25 px-4 py-2 transition-colors hover:border-chalk" />
            </p>
          </div>

          <div data-menu-item className="grid gap-6 border-t border-chalk/20 pt-4 text-[0.95rem] min-[420px]:grid-cols-2">
            <div>
              <p className="t-label text-chalk/50">{t.write}</p>
              <a href={`mailto:${EMAIL}`} tabIndex={open ? 0 : -1} className="link-u mt-2 inline-block break-all">
                {EMAIL}
              </a>
            </div>
            <div>
              <p className="t-label text-chalk/50">{t.based}</p>
              <p className="mt-2">
                {t.basedPlace}
                <br />
                <span className="text-chalk/50">
                  <LocalTime />
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
