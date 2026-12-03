"use client";

import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";

type Tab = "ia" | "web";

// Bascule entre les offres IA et Web : un seul panneau affiché à la fois.
// Les deux restent montés (animations GSAP déjà câblées) ; l'inactif est simplement masqué.
export default function OfferTabs({
  ia,
  web,
  counts,
  labels = { ia: "Automatisations", web: "Sites web", aria: "Type d'offres" },
}: {
  ia: React.ReactNode;
  web: React.ReactNode;
  counts: Record<Tab, number>;
  labels?: { ia: string; web: string; aria: string };
}) {
  const [tab, setTab] = useState<Tab>("ia");
  const tabsRef = useRef<HTMLDivElement>(null);

  // Arrivée depuis l'accueil avec /web-ia#web ou #ia
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (h === "web" || h === "ia") setTab(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // La hauteur de la page change : on recale les déclencheurs du scroll
  useEffect(() => {
    ScrollTrigger.refresh();
  }, [tab]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "ia", label: labels.ia },
    { id: "web", label: labels.web },
  ];

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next: Tab = tab === "ia" ? "web" : "ia";
    setTab(next);
    tabsRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
  };

  return (
    <>
      <div ref={tabsRef} role="tablist" aria-label={labels.aria} onKeyDown={onKey} className="mt-10 inline-flex rounded-full border border-rule p-1">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              data-tab={t.id}
              aria-selected={active}
              aria-controls={`panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`rounded-full px-5 py-2.5 text-[0.95rem] transition-colors duration-300 sm:px-7 ${
                active ? "bg-ink text-chalk" : "text-muted hover:text-ink"
              }`}
            >
              {t.label} <span className={`tabular-nums ${active ? "text-chalk/60" : "text-muted/70"}`}>({counts[t.id]})</span>
            </button>
          );
        })}
      </div>

      {(["ia", "web"] as const).map((id) => (
        <div
          key={id}
          id={`panel-${id}`}
          role="tabpanel"
          aria-labelledby={`tab-${id}`}
          hidden={tab !== id}
          className="offer-panel"
        >
          {id === "ia" ? ia : web}
        </div>
      ))}
    </>
  );
}
