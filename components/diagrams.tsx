// Petits schémas explicatifs, dessinés en HTML et CSS : lisibles, légers, aux couleurs du site.
// Ils montrent un fonctionnement, jamais des chiffres inventés.
// Icônes : Phosphor (licence MIT, phosphoricons.com), en graisse fine comme les titres du site.
import { BellRinging, EnvelopeSimple, Eye, FileText, Hammer, Receipt, RocketLaunch, ShoppingCartSimple } from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { Locale } from "@/lib/i18n";

const FLOW_ICONS: Icon[] = [EnvelopeSimple, FileText, BellRinging, Receipt];
const STEP_ICONS: Icon[] = [ShoppingCartSimple, Hammer, Eye];

const FLOW = {
  fr: {
    caption: "Une demande arrive à 23 h",
    steps: [
      ["Demande", "formulaire, mail, message"],
      ["Devis", "préparé tout seul"],
      ["Relance", "si pas de réponse"],
      ["Facture", "envoyée et suivie"],
    ],
    foot: "Sans ressaisie, sans oubli. Vous validez, le reste suit.",
  },
  en: {
    caption: "A request comes in at 11pm",
    steps: [
      ["Request", "form, email, message"],
      ["Quote", "prepared on its own"],
      ["Follow-up", "if there's no reply"],
      ["Invoice", "sent and tracked"],
    ],
    foot: "No retyping, nothing forgotten. You approve, the rest follows.",
  },
};

// Le trajet d'une demande à travers vos outils : un point ambre parcourt la chaîne
export function AutomationFlow({ locale }: { locale: Locale }) {
  const t = FLOW[locale];
  return (
    <figure data-fade className="mt-12 max-w-lg">
      <figcaption className="t-label flex items-center gap-2 text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden />
        {t.caption}
      </figcaption>
      <div className="relative mt-6">
        {/* Le fil qui relie les étapes, et la demande qui le parcourt */}
        <div aria-hidden className="absolute left-[12.5%] right-[12.5%] top-[1.375rem] h-px bg-ink/25">
          <span className="flow-dot absolute -top-[5px] h-[11px] w-[11px] rounded-full bg-signal shadow-[0_0_0_4px_rgb(255_177_59/0.25)]" />
        </div>
        <ol className="relative grid grid-cols-4">
          {t.steps.map(([name, hint], i) => {
            const StepIcon = FLOW_ICONS[i]!;
            return (
              <li key={name} className="flex flex-col items-center text-center">
                <span className="flow-node grid h-11 w-11 place-items-center rounded-full border border-ink bg-paper" style={{ animationDelay: `${i * 0.9}s` }}>
                  <StepIcon size={20} weight="light" aria-hidden />
                </span>
                <span className="mt-3 text-[0.95rem] font-medium [font-variation-settings:'wdth'_112]">{name}</span>
                <span className="mt-1 px-1 text-[0.78rem] leading-snug text-muted">{hint}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mt-6 border-t border-rule pt-3 text-[0.95rem]">{t.foot}</p>
    </figure>
  );
}

const TIMELINE = {
  fr: {
    title: "Votre site express, jour par jour",
    days: "Jour",
    steps: [
      { at: 1, span: 1, name: "Commande", hint: "en ligne, acompte réglé" },
      { at: 2, span: 5, name: "Fabrication", hint: "vous suivez depuis votre espace" },
      { at: 7, span: 1, name: "Livraison", hint: "vous testez l'aperçu" },
    ],
    live: "En ligne",
    liveHint: "après le solde",
    deposit: "Acompte",
    depositHint: "à la commande",
    balance: "Solde",
    balanceHint: "seulement quand le site vous plaît",
  },
  en: {
    title: "Your express website, day by day",
    days: "Day",
    steps: [
      { at: 1, span: 1, name: "Order", hint: "online, deposit paid" },
      { at: 2, span: 5, name: "Build", hint: "follow it from your account" },
      { at: 7, span: 1, name: "Delivery", hint: "you test the preview" },
    ],
    live: "Live",
    liveHint: "after the balance",
    deposit: "Deposit",
    depositHint: "when ordering",
    balance: "Balance",
    balanceHint: "only once you love the website",
  },
};

// Frise des 7 jours, puis la répartition acompte / solde
export function ExpressTimeline({ locale, depositPct = 30, className = "" }: { locale: Locale; depositPct?: number; className?: string }) {
  const t = TIMELINE[locale];
  return (
    <figure className={`rounded-[10px] bg-chalk p-5 sm:p-7 ${className}`}>
      <figcaption className="t-label text-muted">{t.title}</figcaption>

      {/* 7 jours + la mise en ligne */}
      <div className="mt-6 grid grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.4fr)] gap-x-1">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="t-label text-center tabular-nums text-muted">
            <span className="hidden sm:inline">{t.days} </span>
            {i + 1}
          </span>
        ))}
        <span className="t-label text-center text-ink">→</span>

        {t.steps.map((s, i) => (
          <span
            key={s.name}
            style={{ gridColumn: `${s.at} / span ${s.span}`, animationDelay: `${i * 0.25}s` }}
            className={`timeline-bar mt-2 h-2.5 rounded-full ${i === 1 ? "bg-ink/25" : "bg-ink"}`}
          />
        ))}
        <span style={{ gridColumn: "8", animationDelay: "0.75s" }} className="timeline-bar mt-2 h-2.5 rounded-full bg-signal" />

        {t.steps.map((s, i) => {
          const StepIcon = STEP_ICONS[i]!;
          return (
            <span key={s.name} style={{ gridColumn: `${s.at} / span ${s.span}` }} className="mt-3 hidden min-w-0 flex-col items-center text-center sm:flex">
              <StepIcon size={20} weight="light" aria-hidden className="mb-1 text-muted" />
              <span className="block whitespace-nowrap text-[0.9rem] font-medium [font-variation-settings:'wdth'_112]">{s.name}</span>
              <span className="mt-0.5 hidden text-[0.78rem] leading-snug text-muted sm:block">{s.hint}</span>
            </span>
          );
        })}
        <span style={{ gridColumn: "8" }} className="mt-3 hidden min-w-0 flex-col items-center text-center sm:flex">
          <RocketLaunch size={20} weight="light" aria-hidden className="mb-1 text-signal" />
          <span className="block whitespace-nowrap text-[0.9rem] font-medium [font-variation-settings:'wdth'_112]">{t.live}</span>
          <span className="mt-0.5 hidden text-[0.78rem] leading-snug text-muted sm:block">{t.liveHint}</span>
        </span>
      </div>

      {/* Sur téléphone, les colonnes sont trop étroites : les étapes passent en légende */}
      <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 sm:hidden">
        {[...t.steps.map((st, i) => ({ Icon: STEP_ICONS[i]!, name: st.name, hint: st.hint, live: false })), { Icon: RocketLaunch, name: t.live, hint: t.liveHint, live: true }].map(
          ({ Icon: StepIcon, name, hint, live }) => (
            <li key={name} className="flex gap-2.5">
              <StepIcon size={18} weight="light" aria-hidden className={`mt-0.5 shrink-0 ${live ? "text-signal" : "text-muted"}`} />
              <span>
                <span className="block text-[0.9rem] font-medium [font-variation-settings:'wdth'_112]">{name}</span>
                <span className="block text-[0.78rem] leading-snug text-muted">{hint}</span>
              </span>
            </li>
          ),
        )}
      </ul>

      {/* Répartition du paiement */}
      <div className="mt-7 border-t border-rule pt-5">
        <div className="flex h-9 overflow-hidden rounded-full text-[0.85rem] font-medium tabular-nums">
          <span style={{ width: `${depositPct}%` }} className="flex min-w-[4.5rem] items-center justify-center bg-ink text-chalk">
            {depositPct} %
          </span>
          <span className="flex flex-1 items-center justify-center bg-signal text-ink">{100 - depositPct} %</span>
        </div>
        <div className="mt-2 flex justify-between gap-4 text-[0.85rem]">
          <p>
            <span className="font-medium">{t.deposit}</span> <span className="text-muted">{t.depositHint}</span>
          </p>
          <p className="text-right">
            <span className="font-medium">{t.balance}</span> <span className="text-muted">{t.balanceHint}</span>
          </p>
        </div>
      </div>
    </figure>
  );
}
