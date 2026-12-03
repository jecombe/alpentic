import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Effects from "@/components/effects";
import OfferTabs from "@/components/offer-tabs";
import SiteFooter from "@/components/site-footer";
import { Label, Lines, PageHero, PriceList, SectionHead } from "@/components/ui";
import { contentFor } from "@/lib/content";
import { alternates, isLocale } from "@/lib/i18n";

const fr = {
  metaTitle: "Web & IA",
  metaDescription:
    "Création de sites web et intégration de l'IA pour les entreprises de Bourg-Saint-Maurice et alentours : offres détaillées, prix et exemples concrets.",
  label: "Web & IA",
  title: ["Sites web", "& intégration", "IA"],
  intro: "Un site qui donne envie, et des outils qui vous font gagner des heures en pleine saison. Tout est détaillé ici, prix compris.",
  jumps: [
    { href: "#offres", label: "Les offres" },
    { href: "#exemples", label: "Exemples concrets" },
    { href: "#methode", label: "Méthode" },
  ],
  offers: "Les offres",
  offersMeta: (n: number) => `(${n} offres)`,
  tabs: { ia: "Intégration IA", web: "Sites web", aria: "Type d'offres" },
  ia: {
    title: ["L'IA qui marche", "chez vous."],
    text: "Je ne vous vends pas un logiciel de plus. Je fais marcher ceux que vous avez déjà, je connecte le reste, et je reste là pendant la saison.",
    chatCaption: "Messagerie voyageurs · Chalet Les Sorbiers",
    chatNote: "Exemple · réponse rédigée par l'IA à partir de la base d'infos locales",
    stats: [
      ["40 %", "des TPE-PME utilisent déjà l'IA"],
      ["19 %", "seulement paient une solution adaptée"],
      ["n°1", "des freins : le manque de temps"],
    ],
    source: "Source : baromètre France Num 2026",
    offersTitle: "Les offres IA",
    offersText: "On commence toujours par un appel gratuit pour analyser vos besoins, puis je vous envoie un devis chiffré.",
  },
  web: {
    title: ["Un site qui", "vous ressemble."],
    text: "Rapide, soigné, facile à mettre à jour. En français et en anglais si vos clients viennent de loin. Vous gardez la main sur tout.",
  },
  pricesNote: "Tarifs HT, ajustés après un premier échange.",
  cases: {
    label: (n: number) => `(B) Exemples concrets · (${n})`,
    aria: "Exemples concrets",
    title: ["Ce que ça", "change,", "en vrai."],
    text: "Cinq situations qu'on retrouve partout en Savoie, des stations aux villes, et ce que je mets en place pour chacune.",
    scroll: "Faites défiler →",
    before: "Avant",
    fix: "Ce que je mets en place",
    goal: "L'objectif",
    tools: "Outils :",
  },
  method: { label: "Méthode", meta: "(3 étapes)", title: ["Comment ça", "se passe."] },
};

const en: typeof fr = {
  metaTitle: "Web & AI",
  metaDescription:
    "Websites and AI integration for businesses in Bourg-Saint-Maurice and the Tarentaise valley: detailed offers, prices and real examples.",
  label: "Web & AI",
  title: ["Websites", "& AI", "integration"],
  intro: "A website people want to book from, and tools that save you hours in peak season. Everything is laid out here, prices included.",
  jumps: [
    { href: "#offres", label: "Offers" },
    { href: "#exemples", label: "Real examples" },
    { href: "#methode", label: "How it works" },
  ],
  offers: "Offers",
  offersMeta: (n: number) => `(${n} offers)`,
  tabs: { ia: "AI integration", web: "Websites", aria: "Type of offer" },
  ia: {
    title: ["AI that works", "for you."],
    text: "I won't sell you yet another piece of software. I make the ones you already have work, connect the rest, and stay on hand through the season.",
    chatCaption: "Guest messages · Chalet Les Sorbiers",
    chatNote: "Example · reply written by the AI from the local knowledge base",
    stats: [
      ["40%", "of small businesses in France already use AI"],
      ["19%", "pay for a solution that fits them"],
      ["#1", "obstacle: lack of time"],
    ],
    source: "Source: France Num 2026 survey",
    offersTitle: "AI offers",
    offersText: "We always start with a free call to understand your needs, then I send you a costed quote.",
  },
  web: {
    title: ["A website that", "feels like you."],
    text: "Fast, polished, easy to update. In English and French if your guests come from far away. You stay in control of everything.",
  },
  pricesNote: "Prices exclude VAT and are adjusted after a first conversation.",
  cases: {
    label: (n: number) => `(B) Real examples · (${n})`,
    aria: "Real examples",
    title: ["What it", "changes,", "for real."],
    text: "Five situations you find all over Savoie, from ski resorts to towns, and what I set up for each one.",
    scroll: "Scroll →",
    before: "Before",
    fix: "What I set up",
    goal: "The goal",
    tools: "Tools:",
  },
  method: { label: "How it works", meta: "(3 steps)", title: ["How it", "works."] },
};

export async function generateMetadata({ params }: PageProps<"/[lang]/web-ia">): Promise<Metadata> {
  const { lang } = await params;
  const t = lang === "en" ? en : fr;
  return { title: t.metaTitle, description: t.metaDescription, alternates: alternates("/web-ia", isLocale(lang) ? lang : "fr") };
}

export default async function WebIA({ params }: PageProps<"/[lang]/web-ia">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = lang === "en" ? en : fr;
  const { cases, iaOffers, iaPillars, steps, webOffers } = contentFor(lang);

  return (
    <main className="overflow-x-clip">
      <PageHero
        num="01"
        label={t.label}
        title={[t.title[0], <>{t.title[1]} <em key="e">{t.title[2]}</em></>]}
        intro={t.intro}
        aside={
          <ul className="border-b border-rule">
            {t.jumps.map((j) => (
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
        <SectionHead num="A" label={t.offers} meta={t.offersMeta(iaOffers.length + webOffers.length)} />
        <OfferTabs
          counts={{ ia: iaOffers.length, web: webOffers.length }}
          labels={t.tabs}
          ia={
            <>
              <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
                <div className="col-span-12 lg:col-span-6">
                  <h2 className="t-h2">
                    <Lines lines={[t.ia.title[0], <em key="e">{t.ia.title[1]}</em>]} />
                  </h2>
                  <p data-fade className="mt-8 max-w-md text-muted">{t.ia.text}</p>
                </div>

                {/* Exemple de conversation gérée par l'assistant (en anglais : la clientèle des stations) */}
                <figure data-fade className="col-span-12 self-end rounded-[6px] bg-chalk p-5 sm:p-7 lg:col-span-5 lg:col-start-8">
                  <figcaption className="t-label flex justify-between text-muted">
                    <span>{t.ia.chatCaption}</span>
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
                  <p className="t-label mt-6 border-t border-rule pt-3 text-muted">{t.ia.chatNote}</p>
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
                {t.ia.stats.map(([n, l]) => (
                  <div key={n} data-fade className="col-span-12 border-t border-rule pt-4 sm:col-span-4">
                    <p className="font-serif text-[clamp(4rem,9vw,9rem)] font-light leading-none tracking-[-0.05em]">{n}</p>
                    <p className="mt-3 max-w-[15rem] text-muted">{l}</p>
                  </div>
                ))}
                <Label className="col-span-12">{t.ia.source}</Label>
              </div>

              <div className="mt-24">
                <h3 className="t-h2">
                  <Lines lines={[t.ia.offersTitle]} />
                </h3>
                <p data-fade className="mt-5 max-w-md text-muted">{t.ia.offersText}</p>
                <div className="mt-12">
                  <PriceList offers={iaOffers} />
                  <Label className="mt-4">{t.pricesNote}</Label>
                </div>
              </div>
            </>
          }
          web={
            <>
              <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-8">
                <h2 className="t-h2 col-span-12 md:col-span-7">
                  <Lines lines={[t.web.title[0], <em key="e">{t.web.title[1]}</em>]} />
                </h2>
                <p data-fade className="col-span-12 max-w-md self-end text-muted md:col-span-4 md:col-start-9">{t.web.text}</p>
              </div>
              <div className="mt-14">
                <PriceList offers={webOffers} />
                <Label className="mt-4">{t.pricesNote}</Label>
              </div>
            </>
          }
        />
      </section>

      {/* Cas concrets : défilement horizontal */}
      <section id="exemples" data-hscroll aria-label={t.cases.aria} className="bg-paper-2 motion-reduce:overflow-x-auto">
        <div data-hscroll-track className="flex flex-col lg:h-svh lg:w-max lg:flex-row lg:items-stretch">
          <div className="flex shrink-0 flex-col justify-between px-[var(--gutter)] py-20 lg:w-[34vw] lg:py-24">
            <Label>{t.cases.label(cases.length)}</Label>
            <div>
              <h2 className="t-h2 mt-8">
                <Lines lines={[t.cases.title[0], t.cases.title[1], <em key="t">{t.cases.title[2]}</em>]} />
              </h2>
              <p className="mt-8 max-w-sm text-muted">{t.cases.text}</p>
            </div>
            <Label className="mt-8 hidden lg:block">{t.cases.scroll}</Label>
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
                  <dt className="t-label text-muted">{t.cases.before}</dt>
                  <dd className="mt-1.5 text-muted">{c.before}</dd>
                </div>
                <div>
                  <dt className="t-label text-muted">{t.cases.fix}</dt>
                  <dd className="mt-1.5">{c.fix}</dd>
                </div>
                <div>
                  <dt className="t-label text-signal">{t.cases.goal}</dt>
                  <dd className="mt-1.5 font-serif text-2xl leading-tight tracking-[-0.01em]">{c.goal}</dd>
                </div>
              </dl>
              <Label>
                {t.cases.tools} {c.tools.join(", ")}
              </Label>
            </article>
          ))}
        </div>
      </section>

      {/* Méthode */}
      <section id="methode" className="scroll-mt-20 px-[var(--gutter)] py-[var(--section)]">
        <SectionHead num="C" label={t.method.label} meta={t.method.meta} />
        <h2 className="t-h2 mt-10">
          <Lines lines={[t.method.title[0], <em key="e">{t.method.title[1]}</em>]} />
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

      <SiteFooter locale={lang} />
      <Effects />
    </main>
  );
}
