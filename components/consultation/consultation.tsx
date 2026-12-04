"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import DiagnosticChat from "@/components/diagnostic-chat";
import { DrTrace } from "@/components/consultation/dr-trace";
import { localeOf } from "@/lib/i18n";

// La consultation de Dr Trace : s'ouvre en plein écran depuis n'importe quelle page.
// Pendant qu'elle est ouverte, la page derrière ne défile plus (fini le scroll bloqué
// quand la souris passe sur le chat : il n'est plus dans la page).

export const OPEN_EVENT = "alpentic:consultation";
export const openConsultation = () => window.dispatchEvent(new Event(OPEN_EVENT));

const LAUNCHER = {
  fr: { label: "Bilan gratuit", aria: "Ouvrir la consultation de Dr Trace" },
  en: { label: "Free check-up", aria: "Open Dr Trace's consultation" },
};

// Pages sans bouton flottant : espace client, admin, commande (formulaires)
const QUIET = /^\/(en\/)?(compte|admin|commander)(\/|$)/;

export function Consultation() {
  const pathname = usePathname();
  const locale = localeOf(pathname);
  const [open, setOpen] = useState(false);
  // Le chat n'est monté qu'à la première ouverture, puis gardé : la conversation survit à la fermeture
  const [mounted, setMounted] = useState(false);
  const [showLauncher, setShowLauncher] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpen = () => {
      opener.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    // Lien direct : /…#bilan ouvre la consultation
    if (window.location.hash === "#bilan") onOpen();
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  // Pendant la consultation : page figée, Échap pour sortir, focus rendu à la fermeture
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => {
      html.style.overflow = before;
      window.removeEventListener("keydown", onKey);
      opener.current?.focus?.();
    };
  }, [open]);

  // Le bouton flottant apparaît une fois le haut de page passé
  useEffect(() => {
    const onScroll = () => setShowLauncher(window.scrollY > 480);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  const quiet = QUIET.test(pathname);
  const l = LAUNCHER[locale];

  return (
    <>
      {!quiet && (
        <button
          type="button"
          onClick={openConsultation}
          aria-label={l.aria}
          className={`fixed bottom-5 right-5 z-[45] flex items-center gap-2.5 rounded-full bg-ink py-2 pl-2 pr-5 text-chalk shadow-[0_14px_34px_-12px_rgb(10_22_48/0.6)] ring-1 ring-chalk/10 transition-[transform,opacity] duration-500 ease-[var(--ease-out)] hover:-translate-y-0.5 ${
            showLauncher && !open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
          }`}
        >
          <span className="grid h-10 w-10 place-items-center rounded-full bg-chalk/10">
            <DrTrace className="h-7 w-7" />
          </span>
          <span className="text-[0.95rem] font-medium [font-variation-settings:'wdth'_110]">{l.label}</span>
        </button>
      )}

      {mounted && (
        <div
          data-lenis-prevent
          aria-hidden={!open}
          className={`fixed inset-0 z-[80] flex items-stretch justify-center transition-opacity duration-500 sm:items-center sm:p-6 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        >
          <div className="absolute inset-0 bg-ink/55 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Dr Trace"
            tabIndex={-1}
            className={`relative flex h-[100dvh] w-full max-w-3xl flex-col overflow-hidden bg-chalk outline-none transition-transform duration-500 ease-[var(--ease-out)] sm:h-[min(90dvh,54rem)] sm:rounded-[12px] ${
              open ? "translate-y-0" : "translate-y-8"
            }`}
          >
            <DiagnosticChat locale={locale} onClose={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}

// Bouton qui ouvre la consultation, utilisable dans les pages (composants serveur)
export function ConsultationButton({ children, className = "btn-amber" }: { children: React.ReactNode; className?: string }) {
  return (
    <button type="button" onClick={openConsultation} className={className}>
      {children}
    </button>
  );
}
