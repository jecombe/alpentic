import { ConsultationButton } from "@/components/consultation/consultation";
import { DrTrace, Monitor } from "@/components/consultation/dr-trace";
import { Lines, SectionHead } from "@/components/ui";
import type { Locale } from "@/lib/i18n";

// Le diagnostic, présenté comme une consultation chez Dr Trace : un écran de monitoring
// et un bouton qui ouvre la consultation en plein écran (rien ne défile dans la page).

const T = {
  fr: {
    label: "Diagnostic",
    meta: "Gratuit",
    kicker: "Diagnostic gratuit",
    title: ["Le bilan de santé", "de votre entreprise."],
    text: "Dr Trace, l'assistant d'Alpentic, vous pose cinq questions sur votre activité et vos outils. Puis il vous rédige une ordonnance : ce qu'on peut automatiser, ce que ça change, et le budget.",
    promises: [
      ["2 min", "cinq questions, des réponses en un clic"],
      ["L'ordonnance", "une proposition concrète, avec un budget indicatif"],
      ["Gratuit", "un appel pour affiner, puis un devis chiffré, sans engagement"],
    ],
    screen: "Salle d'examen · patient : votre entreprise",
    vitals: [
      ["Tâches répétitives", "à examiner"],
      ["Temps perdu / semaine", "à mesurer"],
      ["Messages sans réponse", "à vérifier"],
    ],
    cta: "Commencer la consultation",
    note: "Dr Trace consulte 24 h/24, sans rendez-vous.",
  },
  en: {
    label: "Diagnostic",
    meta: "Free",
    kicker: "Free diagnostic",
    title: ["Your business", "check-up."],
    text: "Dr Trace, Alpentic's assistant, asks you five questions about your business and your tools. Then he writes you a prescription: what can be automated, what it changes, and the budget.",
    promises: [
      ["2 min", "five questions, one-click answers"],
      ["The prescription", "a concrete proposal with an indicative budget"],
      ["Free", "a call to refine it, then a costed quote, no commitment"],
    ],
    screen: "Exam room · patient: your business",
    vitals: [
      ["Repetitive tasks", "to examine"],
      ["Time lost / week", "to measure"],
      ["Unanswered messages", "to check"],
    ],
    cta: "Start the consultation",
    note: "Dr Trace sees patients 24/7, no appointment needed.",
  },
};

export default function DiagnosticSection({ num, id = "diagnostic", locale }: { num: string; id?: string; locale: Locale }) {
  const t = T[locale];
  return (
    <section id={id} className="scroll-mt-6 px-[var(--gutter)] pt-[var(--section)]">
      {num ? <SectionHead num={num} label={t.label} meta={t.meta} /> : <p className="t-label text-muted">{t.kicker}</p>}
      <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
        <div className="col-span-12 lg:col-span-5">
          <h2 className="t-h2">
            <Lines lines={[t.title[0], <em key="e">{t.title[1]}</em>]} />
          </h2>
          <p data-fade className="mt-8 max-w-md text-muted">
            {t.text}
          </p>
          <dl className="mt-12 border-b border-rule">
            {t.promises.map(([k, v]) => (
              <div key={k} data-fade className="grid grid-cols-12 gap-x-[var(--gutter)] border-t border-rule py-4">
                <dt className="col-span-4 font-serif text-2xl font-light italic leading-none">{k}</dt>
                <dd className="col-span-8 text-[0.95rem] text-muted">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* L'écran de monitoring */}
        <div className="col-span-12 lg:col-span-7">
          <div className="overflow-hidden rounded-[12px] bg-ink text-chalk shadow-[0_30px_60px_-30px_rgb(10_22_48/0.7)]">
            <div className="flex items-center justify-between gap-4 border-b border-chalk/10 px-5 py-3 sm:px-6">
              <p className="t-label flex items-center gap-2.5 text-glacier">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inset-0 animate-ping rounded-full bg-signal opacity-60 motion-reduce:hidden" />
                  <span className="relative h-2 w-2 rounded-full bg-signal" />
                </span>
                {t.screen}
              </p>
              <span className="t-label tabular-nums text-glacier">REC</span>
            </div>

            <div className="relative h-40 border-b border-chalk/10 text-signal sm:h-48">
              {/* Quadrillage de moniteur */}
              <div aria-hidden className="absolute inset-0 bg-[linear-gradient(rgb(142_164_191/0.08)_1px,transparent_1px),linear-gradient(90deg,rgb(142_164_191/0.08)_1px,transparent_1px)] bg-[size:24px_24px]" />
              <Monitor className="absolute inset-0 h-full w-full" />
            </div>

            <div className="grid grid-cols-12 items-center gap-x-[var(--gutter)] gap-y-6 px-5 py-6 sm:px-6">
              <div className="col-span-12 flex items-center gap-4 sm:col-span-5">
                <span className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-chalk/8 ring-1 ring-chalk/15">
                  <DrTrace className="h-14 w-14" label="Dr Trace" />
                </span>
                <div>
                  <p className="font-serif text-[1.7rem] leading-none tracking-[-0.03em]">Dr Trace</p>
                  <p className="t-label mt-1.5 text-glacier">{t.note}</p>
                </div>
              </div>
              <dl className="col-span-12 space-y-2 sm:col-span-7">
                {t.vitals.map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-4 border-b border-chalk/10 pb-2 text-[0.95rem]">
                    <dt className="text-chalk/80">{k}</dt>
                    <dd className="t-label text-signal">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="col-span-12">
                <ConsultationButton>{t.cta} →</ConsultationButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
