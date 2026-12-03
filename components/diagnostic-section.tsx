import DiagnosticChat from "@/components/diagnostic-chat";
import { Lines, SectionHead } from "@/components/ui";
import type { Locale } from "@/lib/i18n";

const T = {
  fr: {
    label: "Diagnostic",
    meta: "Gratuit",
    kicker: "Diagnostic gratuit",
    title: ["Dites-moi", "où ça coince.", "On vous dit quoi automatiser."],
    text: "Votre secteur, ce qui vous prend du temps, les outils que vous avez déjà : l'assistant vous propose une solution concrète, avec un budget indicatif. Si ça vous parle, je vous envoie un devis gratuit.",
    promises: [
      ["2 min", "cinq questions, des réponses en un clic"],
      ["Sur mesure", "une proposition pensée pour votre métier et vos outils"],
      ["Gratuit", "un appel pour affiner, puis un devis chiffré, sans engagement"],
    ],
  },
  en: {
    label: "Diagnostic",
    meta: "Free",
    kicker: "Free diagnostic",
    title: ["Tell me", "where it hurts.", "We'll show what to automate."],
    text: "Your trade, what eats your time, the tools you already use: the assistant suggests a concrete solution with an indicative budget. If it makes sense, I send you a free quote.",
    promises: [
      ["2 min", "five questions, one-click answers"],
      ["Tailored", "a proposal built around your business and your tools"],
      ["Free", "a call to refine it, then a costed quote, no commitment"],
    ],
  },
};

// Section diagnostic : texte à gauche, conversation à droite
export default function DiagnosticSection({ num, id = "diagnostic", locale }: { num: string; id?: string; locale: Locale }) {
  const t = T[locale];
  return (
    <section id={id} className="scroll-mt-6 px-[var(--gutter)] pt-[var(--section)]">
      {num ? <SectionHead num={num} label={t.label} meta={t.meta} /> : <p className="t-label text-muted">{t.kicker}</p>}
      <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
        <div className="col-span-12 lg:col-span-5">
          <h2 className="t-h2">
            <Lines lines={[t.title[0], t.title[1], <em key="e">{t.title[2]}</em>]} />
          </h2>
          <p data-fade className="mt-8 max-w-md text-muted">{t.text}</p>
          <dl className="mt-12 border-b border-rule">
            {t.promises.map(([k, v]) => (
              <div key={k} data-fade className="grid grid-cols-12 gap-x-[var(--gutter)] border-t border-rule py-4">
                <dt className="col-span-4 font-serif text-2xl font-light italic leading-none">{k}</dt>
                <dd className="col-span-8 text-[0.95rem] text-muted">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="col-span-12 lg:col-span-7">
          <DiagnosticChat locale={locale} />
        </div>
      </div>
    </section>
  );
}
