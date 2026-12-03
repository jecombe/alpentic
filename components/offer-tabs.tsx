"use client";

import { createContext, use, useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// Bascule Automatisations / Sites web de la page Offres. L'onglet choisi est partagé :
// il change les offres ET les exemples concrets plus bas dans la page.

export type Tab = "ia" | "web";

const TabContext = createContext<{ tab: Tab; setTab: (t: Tab) => void } | null>(null);

function useTab() {
  const ctx = use(TabContext);
  if (!ctx) throw new Error("OfferTabsProvider manquant");
  return ctx;
}

export function OfferTabsProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTabState] = useState<Tab>("ia");

  // Arrivée depuis l'accueil avec /web-ia#web ou #ia
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (h === "web" || h === "ia") setTabState(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // La hauteur et la largeur des sections changent : on recale les déclencheurs du scroll
  useEffect(() => {
    ScrollTrigger.refresh();
  }, [tab]);

  // L'adresse suit l'onglet (lien partageable), sans faire défiler la page
  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, "", `#${t}`);
  };

  return <TabContext value={{ tab, setTab }}>{children}</TabContext>;
}

// Grand sélecteur centré, avec une pastille qui glisse d'un onglet à l'autre
export function OfferSwitcher({
  counts,
  labels,
  question,
}: {
  counts: Record<Tab, number>;
  labels: { ia: string; web: string; aria: string };
  question: string;
}) {
  const { tab, setTab } = useTab();
  const ref = useRef<HTMLDivElement>(null);
  const tabs: Tab[] = ["ia", "web"];

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next: Tab = tab === "ia" ? "web" : "ia";
    setTab(next);
    ref.current?.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
  };

  return (
    <div className="mt-12 flex flex-col items-center text-center">
      <p className="t-label text-muted">{question}</p>
      <div
        ref={ref}
        role="tablist"
        aria-label={labels.aria}
        onKeyDown={onKey}
        className="relative mt-4 grid w-full max-w-[36rem] grid-cols-2 rounded-full bg-chalk p-1.5 shadow-[0_1px_0_rgb(10_22_48/0.06),0_12px_32px_-12px_rgb(10_22_48/0.25)] ring-1 ring-rule"
      >
        {/* La pastille glisse sous l'onglet actif */}
        <span
          aria-hidden
          className={`absolute inset-y-1.5 left-1.5 w-[calc(50%-0.375rem)] rounded-full bg-ink transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none ${
            tab === "web" ? "translate-x-full" : "translate-x-0"
          }`}
        />
        {tabs.map((id) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              data-tab={id}
              aria-selected={active}
              aria-controls={`panel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(id)}
              className={`relative z-10 flex min-h-14 items-center justify-center gap-2 rounded-full px-4 text-[1.05rem] font-medium transition-colors duration-500 [font-variation-settings:'wdth'_112] sm:min-h-16 sm:text-[1.2rem] ${
                active ? "text-chalk" : "text-muted hover:text-ink"
              }`}
            >
              {labels[id]}
              <span
                className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[0.8rem] tabular-nums transition-colors duration-500 ${
                  active ? "bg-signal text-ink" : "bg-paper-2 text-muted"
                }`}
              >
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Panneau d'offres : un seul visible, il entre en fondu à chaque changement d'onglet
export function OfferPanel({ id, children }: { id: Tab; children: React.ReactNode }) {
  const { tab } = useTab();
  return (
    <div id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id} className="offer-panel">
      {children}
    </div>
  );
}

// Contenu propre à un onglet, sans boîte (les enfants restent dans la mise en page du parent)
// `inline` : dans un paragraphe, où un <div> n'est pas permis
export function ForTab({ id, inline, children }: { id: Tab; inline?: boolean; children: React.ReactNode }) {
  const { tab } = useTab();
  const Tag = inline ? "span" : "div";
  return (
    <Tag hidden={tab !== id} className="contents">
      {children}
    </Tag>
  );
}
