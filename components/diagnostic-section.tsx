import DiagnosticChat from "@/components/diagnostic-chat";
import { Lines, SectionHead } from "@/components/ui";


const promises = [
  ["2 min", "cinq questions, des réponses en un clic"],
  ["Sur mesure", "une proposition pensée pour votre métier et vos outils"],
  ["Gratuit", "un appel pour affiner, puis un devis chiffré, sans engagement"],
];

// Section diagnostic : texte à gauche, conversation à droite
export default function DiagnosticSection({ num, id = "diagnostic" }: { num: string; id?: string }) {
  return (
    <section id={id} className="scroll-mt-6 px-[var(--gutter)] pt-[var(--section)]">
      {num ? <SectionHead num={num} label="Diagnostic IA" meta="Gratuit" /> : <p className="t-label text-muted">Diagnostic IA, gratuit</p>}
      <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
        <div className="col-span-12 lg:col-span-5">
          <h2 className="t-h2">
            <Lines lines={["Dites-moi", "où ça coince.", <em key="e">L&apos;IA vous répond.</em>]} />
          </h2>
          <p data-fade className="mt-8 max-w-md text-muted">
            Votre secteur, ce qui vous prend du temps, les outils que vous avez déjà : l&apos;assistant
            vous propose une solution concrète, avec un budget indicatif. Si ça vous parle, je vous
            envoie un devis gratuit.
          </p>
          <dl className="mt-12 border-b border-rule">
            {promises.map(([k, v]) => (
              <div key={k} data-fade className="grid grid-cols-12 gap-x-[var(--gutter)] border-t border-rule py-4">
                <dt className="col-span-4 font-serif text-2xl font-light italic leading-none">{k}</dt>
                <dd className="col-span-8 text-[0.95rem] text-muted">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="col-span-12 lg:col-span-7">
          <DiagnosticChat />
        </div>
      </div>
    </section>
  );
}
