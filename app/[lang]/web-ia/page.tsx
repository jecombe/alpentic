import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutomationFlow, SiteTimeline } from "@/components/diagrams";
import Effects from "@/components/effects";
import { LaunchBanner } from "@/components/launch-banner";
import { Suspense } from "react";
import { ForTab, OfferPanel, OfferSwitcher, OfferTabsProvider } from "@/components/offer-tabs";
import SiteFooter from "@/components/site-footer";
import { Label, Lines, PageHero, PriceList, SectionHead } from "@/components/ui";
import { contentFor } from "@/lib/content";
import { alternates, isLocale, lp } from "@/lib/i18n";

const fr = {
  metaTitle: "Offres : sites web et automatisations",
  metaDescription:
    "Sites web en ligne en 7 jours et automatisation des tâches répétitives, à distance, pour les entreprises en France et à l'étranger : offres détaillées, prix et exemples concrets.",
  label: "Offres",
  title: ["Sites web", "& tâches", "automatisées"],
  intro: "Un site qui donne envie, en ligne en 7 jours, et des automatisations qui vous rendent des heures chaque semaine. Tout est détaillé ici, prix compris.",
  jumps: [
    { href: "#offres", label: "Les offres" },
    { href: "#exemples", label: "Exemples concrets" },
    { href: "#methode", label: "Méthode" },
  ],
  offers: "Les offres",
  offersMeta: (n: number) => `(${n} offres)`,
  tabs: { ia: "Automatisations", web: "Sites web", aria: "Type d'offres" },
  question: "Vous cherchez plutôt…",
  ia: {
    title: ["Les tâches répétitives,", "automatisées."],
    text: "Je ne vous vends pas un logiciel de plus. Je fais marcher ceux que vous avez déjà, je connecte le reste, et je reste disponible ensuite, à distance.",
    chatCaption: "Messagerie voyageurs · Chalet Les Sorbiers",
    chatNote: "Exemple · réponse rédigée automatiquement à partir de la base d'infos locales",
    stats: [
      ["40 %", "des TPE-PME utilisent déjà l'IA"],
      ["19 %", "seulement paient une solution adaptée"],
      ["n°1", "des freins : le manque de temps"],
    ],
    source: "Source : baromètre France Num 2026",
    offersTitle: "Les offres automatisation",
    offersText: "On commence toujours par un appel gratuit pour analyser vos besoins, puis je vous envoie un devis chiffré.",
    book: "Réserver un premier appel",
  },
  web: {
    title: ["Un site qui vous ressemble,", "en ligne en 7 jours."],
    text: "Rapide, soigné, facile à mettre à jour. Vous commandez en ligne, réglez un acompte, testez le site sur son aperçu et ne payez le solde que quand il vous plaît.",
    cta: "Commander mon site",
    care: "Après la mise en ligne, pour chaque site :",
    seoTitle: "Référencement",
    seoBase: "De base, sur toutes les offres : titres et descriptions travaillés pour Google, plan du site, fiche entreprise lisible par les moteurs de recherche.",
    seoAdvanced: "Poussé, sur le site vitrine et le sur mesure : en plus, des pages pensées pour votre ville et votre métier, votre fiche Google Business créée ou reprise, l'inscription et le suivi dans Google Search Console.",
  },
  pricesNote: "Tarifs HT, ajustés après un premier échange.",
  cases: {
    label: (n: number) => `(B) Exemples concrets · (${n})`,
    aria: "Exemples concrets",
    title: ["Ce que ça", "change,", "en vrai."],
    text: "Cinq situations qu'on retrouve partout, de l'artisan à l'agence, et ce que j'automatise pour chacune.",
    textWeb: "Quatre commerces, ce qui leur manquait en ligne, et ce que leur nouveau site a changé.",
    scroll: "Faites défiler →",
    before: "Avant",
    fix: "Ce que je mets en place",
    goal: "L'objectif",
    tools: "Outils :",
  },
  method: { label: "Méthode", meta: "(3 étapes)", title: ["Comment ça", "se passe."] },
};

const en: typeof fr = {
  metaTitle: "Offers: websites and automation",
  metaDescription:
    "Websites live in 7 days and automation of repetitive tasks, delivered remotely for businesses in France and abroad: detailed offers, prices and real examples.",
  label: "Offers",
  title: ["Websites", "&", "automation"],
  intro: "A website people want to book from, live in 7 days, and automations that give you hours back every week. Everything is laid out here, prices included.",
  jumps: [
    { href: "#offres", label: "Offers" },
    { href: "#exemples", label: "Real examples" },
    { href: "#methode", label: "How it works" },
  ],
  offers: "Offers",
  offersMeta: (n: number) => `(${n} offers)`,
  tabs: { ia: "Automation", web: "Websites", aria: "Type of offer" },
  question: "You're looking for…",
  ia: {
    title: ["Repetitive tasks,", "automated."],
    text: "I won't sell you yet another piece of software. I make the ones you already have work, connect the rest, and stay available afterwards, remotely.",
    chatCaption: "Guest messages · Chalet Les Sorbiers",
    chatNote: "Example · reply written automatically from the local knowledge base",
    stats: [
      ["40%", "of small businesses in France already use AI"],
      ["19%", "pay for a solution that fits them"],
      ["#1", "obstacle: lack of time"],
    ],
    source: "Source: France Num 2026 survey",
    offersTitle: "Automation offers",
    offersText: "We always start with a free call to understand your needs, then I send you a costed quote.",
    book: "Book a first call",
  },
  web: {
    title: ["A website that feels like you,", "live in 7 days."],
    text: "Fast, polished, easy to update. Order online, pay a deposit, test the website on its preview and only pay the balance once you love it.",
    cta: "Order my website",
    care: "Once live, for every website:",
    seoTitle: "SEO",
    seoBase: "Basic, on every offer: titles and descriptions written for Google, a sitemap, and business details search engines can read.",
    seoAdvanced: "Advanced, on the business website and custom build: on top of that, pages written for your town and trade, your Google Business profile set up or taken over, and Google Search Console set up and monitored.",
  },
  pricesNote: "Prices exclude VAT and are adjusted after a first conversation.",
  cases: {
    label: (n: number) => `(B) Real examples · (${n})`,
    aria: "Real examples",
    title: ["What it", "changes,", "for real."],
    text: "Five situations you find everywhere, from tradespeople to agencies, and what I automate for each one.",
    textWeb: "Four businesses, what they were missing online, and what their new website changed.",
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
  const { cases, webCases, carePlan, iaOffers, iaPillars, steps, webOffers } = contentFor(lang);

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

      <OfferTabsProvider>
        {/* Offres : bascule Automatisations / Sites web, automatisations par défaut */}
        <section id="offres" className="scroll-mt-20 px-[var(--gutter)] pb-[var(--section)]">
          {/* Ancres conservées pour les liens /web-ia#ia et /web-ia#web */}
          <span id="ia" className="block scroll-mt-20" aria-hidden />
          <span id="web" className="block scroll-mt-20" aria-hidden />
          <SectionHead num="A" label={t.offers} meta={t.offersMeta(iaOffers.length + webOffers.length)} />
          <OfferSwitcher counts={{ ia: iaOffers.length, web: webOffers.length }} labels={t.tabs} question={t.question} />
          <OfferPanel id="ia">
            <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
              <div className="col-span-12 lg:col-span-6">
                <h2 className="t-h2">
                  <Lines lines={[t.ia.title[0], <em key="e">{t.ia.title[1]}</em>]} />
                </h2>
                <p data-fade className="mt-8 max-w-md text-muted">{t.ia.text}</p>
                <AutomationFlow locale={lang} />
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
                <p className="mt-10">
                  <Link href={lp(lang, "/commander/rendez-vous")} className="btn-amber">
                    {t.ia.book}
                  </Link>
                </p>
              </div>
            </div>
          </OfferPanel>
          <OfferPanel id="web">
            <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-8">
              <h2 className="t-h2 col-span-12 md:col-span-7">
                <Lines lines={[t.web.title[0], <em key="e">{t.web.title[1]}</em>]} />
              </h2>
              <p data-fade className="col-span-12 max-w-md self-end text-muted md:col-span-4 md:col-start-9">{t.web.text}</p>
            </div>
            <div className="mt-12">
              <Suspense fallback={null}>
                <LaunchBanner locale={lang} />
              </Suspense>
            </div>
            <div className="mt-14">
              <PriceList offers={webOffers} />
              {/* Ce que couvrent les deux niveaux de référencement */}
              <div className="mt-6 grid gap-4 rounded-[6px] border border-rule px-5 py-4 text-[0.95rem] sm:grid-cols-[auto_1fr_1fr] sm:gap-x-8">
                <p className="t-label text-muted sm:pt-0.5">{t.web.seoTitle}</p>
                <p>{t.web.seoBase}</p>
                <p>{t.web.seoAdvanced}</p>
              </div>
              {/* Le suivi n'est pas un quatrième choix : il accompagne chaque site après la mise en ligne */}
              <p className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-[6px] bg-chalk px-5 py-4 text-[0.97rem]">
                <span className="font-medium">
                  {carePlan.name} · {carePlan.price}
                </span>
                <span className="text-muted">
                  {t.web.care} {carePlan.includes.join(", ").toLowerCase()}.
                </span>
              </p>
              <Label className="mt-4">{t.pricesNote}</Label>
            </div>
            <SiteTimeline locale={lang} className="mt-14 max-w-3xl" />
            <p className="mt-10">
              <Link href={lp(lang, "/commander")} className="btn-amber">
                {t.web.cta}
              </Link>
            </p>
          </OfferPanel>
        </section>

        {/* Cas concrets : défilement horizontal */}
        <section id="exemples" data-hscroll aria-label={t.cases.aria} className="bg-paper-2 motion-reduce:overflow-x-auto">
          <div data-hscroll-track className="flex flex-col lg:h-svh lg:w-max lg:flex-row lg:items-stretch">
            <div className="flex shrink-0 flex-col justify-between px-[var(--gutter)] py-20 lg:w-[34vw] lg:py-24">
              <Label>
                <ForTab inline id="ia">{t.cases.label(cases.length)}</ForTab>
                <ForTab inline id="web">{t.cases.label(webCases.length)}</ForTab>
              </Label>
              <div>
                <h2 className="t-h2 mt-8">
                  <Lines lines={[t.cases.title[0], t.cases.title[1], <em key="t">{t.cases.title[2]}</em>]} />
                </h2>
                <p className="mt-8 max-w-sm text-muted">
                  <ForTab inline id="ia">{t.cases.text}</ForTab>
                  <ForTab inline id="web">{t.cases.textWeb}</ForTab>
                </p>
              </div>
              <Label className="mt-8 hidden lg:block">{t.cases.scroll}</Label>
            </div>
            {([["ia", cases], ["web", webCases]] as const).map(([id, list]) => (
              <ForTab key={id} id={id}>
                {list.map((c, i) => (
                  <article
                    key={c.who}
                    style={{ animationDelay: `${i * 70}ms` }}
                    className="case-in flex shrink-0 flex-col gap-8 border-t border-rule px-[var(--gutter)] py-12 lg:w-[min(30rem,32vw)] lg:justify-between lg:border-l lg:border-t-0 lg:py-24"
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
              </ForTab>
            ))}
          </div>
        </section>
      </OfferTabsProvider>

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
