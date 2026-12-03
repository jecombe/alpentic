import type { Metadata } from "next";
import Effects from "@/components/effects";
import OfferTabs from "@/components/offer-tabs";
import SiteFooter from "@/components/site-footer";
import { Label, Lines, PageHero, PriceList, SectionHead } from "@/components/ui";
import { cases, iaOffers, iaPillars, steps, webOffers } from "@/lib/content";

export const metadata: Metadata = {
  title: "Web & IA",
  description:
    "Création de sites web et intégration de l'IA pour les entreprises de Bourg-Saint-Maurice et alentours : offres détaillées, prix et exemples concrets.",
};

const jumps = [
  { href: "#offres", label: "Les offres" },
  { href: "#exemples", label: "Exemples concrets" },
  { href: "#methode", label: "Méthode" },
];

export default function WebIA() {
  return (
    <main className="overflow-x-clip">
      <PageHero
        num="01"
        label="Web & IA"
        title={["Sites web", <>&amp; intégration <em key="e">IA</em></>]}
        intro="Un site qui donne envie, et des outils qui vous font gagner des heures en pleine saison. Tout est détaillé ici, prix compris."
        aside={
          <ul className="border-b border-rule">
            {jumps.map((j) => (
              <li key={j.href} className="border-t border-rule">
                <a href={j.href} className="flex justify-between py-2.5 transition-[padding] duration-500 hover:pl-2">
                  {j.label} <span aria-hidden>↓</span>
                </a>
              </li>
            ))}
          </ul>
        }
      />

      {/* Offres : bascule IA / Web, IA par défaut */}
      <section id="offres" className="scroll-mt-20 px-[var(--gutter)] pb-[var(--section)]">
        {/* Ancres conservées pour les liens /web-ia#ia et /web-ia#web */}
        <span id="ia" className="block scroll-mt-20" aria-hidden />
        <span id="web" className="block scroll-mt-20" aria-hidden />
        <SectionHead num="A" label="Les offres" meta={`(${iaOffers.length + webOffers.length} offres)`} />
        <OfferTabs
          counts={{ ia: iaOffers.length, web: webOffers.length }}
          ia={
            <>
            <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
              <div className="col-span-12 lg:col-span-6">
                <h2 className="t-h2">
                  <Lines lines={["L'IA qui marche", <em key="e">chez vous.</em>]} />
                </h2>
                <p data-fade className="mt-8 max-w-md text-muted">
                  Je ne vous vends pas un logiciel de plus. Je fais marcher ceux que vous avez déjà,
                  je connecte le reste, et je reste là pendant la saison.
                </p>
              </div>

              {/* Exemple de conversation gérée par l'assistant */}
              <figure data-fade className="col-span-12 self-end rounded-[6px] bg-chalk p-5 sm:p-7 lg:col-span-5 lg:col-start-8">
                <figcaption className="t-label flex justify-between text-muted">
                  <span>Messagerie voyageurs · Chalet Les Sorbiers</span>
                  <span>23:14</span>
                </figcaption>
                <div className="mt-6 space-y-3 text-[0.95rem] leading-snug">
                  <p className="max-w-[85%] rounded-[14px] rounded-bl-[3px] bg-paper-2 px-4 py-3">
                    Hi! We just arrived. What&apos;s the wifi code? And where do we buy ski passes for tomorrow?
                  </p>
                  <p className="ml-auto max-w-[85%] rounded-[14px] rounded-br-[3px] bg-ink px-4 py-3 text-chalk">
                    Welcome Emma! Wifi: <b>Sorbiers-Guest</b>, the code is on the fridge. Passes can be bought online
                    tonight and collected at the machines by the funicular. The free shuttle stops 200 m from the chalet.
                  </p>
                  <p className="max-w-[85%] rounded-[14px] rounded-bl-[3px] bg-paper-2 px-4 py-3">Perfect, thanks!</p>
                </div>
                <p className="t-label mt-6 border-t border-rule pt-3 text-muted">
                  Exemple · réponse rédigée par l&apos;IA à partir de la base d&apos;infos locales
                </p>
              </figure>
            </div>

            <ol className="mt-24 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-10">
              {iaPillars.map((p, i) => (
                <li key={p.t} data-fade className="col-span-12 border-t border-ink pt-4 md:col-span-4">
                  <p className="font-serif text-5xl font-light italic">{i + 1}.</p>
                  <h3 className="t-h3 mt-8">{p.t}</h3>
                  <p className="mt-4 max-w-sm text-muted">{p.d}</p>
                </li>
              ))}
            </ol>

            <div className="mt-24 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-10">
              {[
                ["40 %", "des TPE-PME utilisent déjà l'IA"],
                ["19 %", "seulement paient une solution adaptée"],
                ["n°1", "des freins : le manque de temps"],
              ].map(([n, l]) => (
                <div key={n} data-fade className="col-span-12 border-t border-rule pt-4 sm:col-span-4">
                  <p className="font-serif text-[clamp(4rem,9vw,9rem)] font-light leading-none tracking-[-0.05em]">{n}</p>
                  <p className="mt-3 max-w-[15rem] text-muted">{l}</p>
                </div>
              ))}
              <Label className="col-span-12">Source : baromètre France Num 2026</Label>
            </div>

            <div className="mt-24">
              <h3 className="t-h2">
                <Lines lines={["Les offres IA"]} />
              </h3>
              <p data-fade className="mt-5 max-w-md text-muted">
                On commence toujours par un appel gratuit pour analyser vos besoins, puis je vous envoie un devis chiffré.
              </p>
              <div className="mt-12">
                <PriceList offers={iaOffers} />
                <Label className="mt-4">Tarifs HT, ajustés après un premier échange.</Label>
              </div>
            </div>
            </>
          }
          web={
            <>
            <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-8">
              <h2 className="t-h2 col-span-12 md:col-span-7">
                <Lines lines={["Un site qui", <em key="e">vous ressemble.</em>]} />
              </h2>
              <p data-fade className="col-span-12 max-w-md self-end text-muted md:col-span-4 md:col-start-9">
                Rapide, soigné, facile à mettre à jour. En français et en anglais si vos clients
                viennent de loin. Vous gardez la main sur tout.
              </p>
            </div>
            <div className="mt-14">
              <PriceList offers={webOffers} />
              <Label className="mt-4">Tarifs HT, ajustés après un premier échange.</Label>
            </div>
            </>
          }
        />
      </section>

      {/* Cas concrets : défilement horizontal */}
      <section id="exemples" data-hscroll aria-label="Exemples concrets" className="bg-paper-2 motion-reduce:overflow-x-auto">
        <div data-hscroll-track className="flex flex-col lg:h-svh lg:w-max lg:flex-row lg:items-stretch">
          <div className="flex shrink-0 flex-col justify-between px-[var(--gutter)] py-20 lg:w-[34vw] lg:py-24">
            <Label>(B) Exemples concrets · ({cases.length})</Label>
            <div>
              <h2 className="t-h2 mt-8">
                <Lines lines={["Ce que ça", "change,", <em key="t">en vrai.</em>]} />
              </h2>
              <p className="mt-8 max-w-sm text-muted">
                Cinq situations qu&apos;on retrouve partout en Savoie, des stations aux villes, et ce que je mets en
                place pour chacune.
              </p>
            </div>
            <Label className="mt-8 hidden lg:block">Faites défiler →</Label>
          </div>
          {cases.map((c, i) => (
            <article
              key={c.who}
              className="flex shrink-0 flex-col gap-8 border-t border-rule px-[var(--gutter)] py-12 lg:w-[min(30rem,32vw)] lg:justify-between lg:border-l lg:border-t-0 lg:py-24"
            >
              <div>
                <Label>
                  {String(i + 1).padStart(2, "0")} · {c.size}
                </Label>
                <h3 className="t-h3 mt-4">{c.who}</h3>
              </div>
              <dl className="space-y-6 text-[0.95rem] leading-relaxed">
                <div>
                  <dt className="t-label text-muted">Avant</dt>
                  <dd className="mt-1.5 text-muted">{c.before}</dd>
                </div>
                <div>
                  <dt className="t-label text-muted">Ce que je mets en place</dt>
                  <dd className="mt-1.5">{c.fix}</dd>
                </div>
                <div>
                  <dt className="t-label text-signal">L&apos;objectif</dt>
                  <dd className="mt-1.5 font-serif text-2xl leading-tight tracking-[-0.01em]">{c.goal}</dd>
                </div>
              </dl>
              <Label>Outils : {c.tools.join(", ")}</Label>
            </article>
          ))}
        </div>
      </section>

      {/* Méthode */}
      <section id="methode" className="scroll-mt-20 px-[var(--gutter)] py-[var(--section)]">
        <SectionHead num="C" label="Méthode" meta="(3 étapes)" />
        <h2 className="t-h2 mt-10">
          <Lines lines={["Comment ça", <em key="e">se passe.</em>]} />
        </h2>
        <ol className="mt-14 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-10">
          {steps.map((s, i) => (
            <li key={s.t} data-fade className="col-span-12 border-t border-ink pt-4 md:col-span-4">
              <p className="font-serif text-[clamp(4rem,8vw,7rem)] font-light leading-none tracking-[-0.05em]">0{i + 1}</p>
              <h3 className="mt-8 text-xl">{s.t}</h3>
              <p className="mt-2 text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <SiteFooter />
      <Effects />
    </main>
  );
}
