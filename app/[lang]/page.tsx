import Link from "next/link";
import { notFound } from "next/navigation";
import NightScene from "@/components/night-scene";
import ProximityTitle from "@/components/proximity-title";
import AgentLog from "@/components/agent-log";
import PortraitScene from "@/components/portrait-scene";
import Effects from "@/components/effects";
import { LaunchBanner } from "@/components/launch-banner";
import { Suspense } from "react";
import SiteFooter from "@/components/site-footer";
import DiagnosticSection from "@/components/diagnostic-section";
import { ArrowLink, Lines } from "@/components/ui";
import { contentFor } from "@/lib/content";
import { caseHours } from "@/lib/night";
import { isLocale, lp } from "@/lib/i18n";

const fr = {
  hero: ["Vos tâches,", "on les automatise.", "Votre site,", "on s'en occupe."],
  intro: "Des tâches qui vous prennent des heures chaque semaine ? On les automatise. Un site à créer ou à refaire ? Il est en ligne en 7 jours. Basé en Savoie, disponible à distance, où que vous soyez.",
  ctaCall: "Réserver un premier appel",
  ctaSite: "Mon site en 7 jours",
  logLabel: "Ce qui tourne tout seul cette nuit",
  // Les trois formes que prend la nuée de points, dans l'ordre du scroll
  chapters: [
    {
      id: "automatisations",
      kicker: "Les automatisations",
      title: ["Les tâches répétitives,", "c'est fini."],
      text: "Devis, relances, factures, réservations, avis clients : chaque demande traverse vos logiciels sans ressaisie, et les messages se rédigent tout seuls. On relie les outils que vous avez déjà.",
      facts: [["dès 490 €", "par workflow"], ["0", "copier-coller"]],
      href: "/commander#ia",
      cta: "Réserver un premier appel",
    },
    {
      kicker: "Les réponses aux clients",
      title: ["Vos clients ont leur", "réponse, même à 23h."],
      text: "Accès, horaires, tarifs, disponibilités : un assistant répond à vos clients jour et nuit, à partir de vos propres infos. Quand il ne sait pas, il vous passe la main.",
      facts: [["dès 790 €", "assistant sur votre site"], ["FR / EN", "et d'autres langues si besoin"]],
      href: "/commander#ia",
      cta: "Réserver un premier appel",
    },
    {
      id: "site",
      launch: true,
      kicker: "Votre site",
      title: ["Votre site en ligne", "en 7 jours."],
      text: "Vous choisissez une offre et réglez un acompte en ligne. Vous suivez la fabrication depuis votre espace, testez le site sur son adresse d'aperçu, et ne payez le solde que quand il vous plaît. Ensuite, l'hébergement : 100 € par an, nom de domaine et mises à jour compris.",
      facts: [["dès 490 €", "page de lancement"], ["7 jours", "jusqu'à la mise en ligne"]],
      href: "/commander#web",
      cta: "Commander mon site",
    },
  ],
  night: {
    label: "Exemples concrets",
    title: ["Une nuit", "ordinaire,", "heure par heure."],
    text: "Cinq métiers, ce qui leur prenait du temps, et ce qui tourne maintenant tout seul.",
    before: "Avant",
    fix: "Ce que je mets en place",
    goal: "Résultat visé",
    end: "Et votre métier ?",
    endLink: "Faites le diagnostic gratuit.",
  },
  team: {
    label: "Qui est derrière",
    title: ["Un développeur,", "pas une agence."],
    lead: "Jérémy, fondateur d'Alpentic. Quatre ans de missions où une erreur coûte cher : trading algorithmique, finance décentralisée, une plateforme à 40 000 utilisateurs.",
    text: "Aujourd'hui basé en Savoie, je mets cette rigueur au service des entreprises, en France comme à l'étranger. Un seul interlocuteur, disponible à distance, qui suit votre projet du premier appel à la mise en ligne.",
    career: [
      { y: "2025–26", r: "Full stack, plateforme blockchain grand public", l: "Lyon" },
      { y: "2024", r: "Full stack, protocole d'échange décentralisé", l: "Suisse" },
      { y: "2020–23", r: "Backend, fintech de trading algorithmique", l: "Lyon" },
      { y: "2019", r: "Smart contracts, startup blockchain", l: "Montréal" },
      { y: "2017–20", r: "École 42", l: "Lyon" },
    ],
    project: "Voir le dernier projet : Atelier Felix",
  },
};

const en: typeof fr = {
  hero: ["Your busywork,", "we automate it.", "Your website,", "we've got it."],
  intro: "Tasks that eat hours every week? We automate them. A website to build or rebuild? It's live in 7 days. Based in Savoie, available remotely wherever you are.",
  ctaCall: "Book a first call",
  ctaSite: "My website in 7 days",
  logLabel: "What runs on its own tonight",
  chapters: [
    {
      id: "automatisations",
      kicker: "Automations",
      title: ["Repetitive tasks,", "gone."],
      text: "Quotes, follow-ups, invoices, bookings, reviews: every request flows through your software with no retyping, and the messages write themselves. We connect the tools you already use.",
      facts: [["from €490", "per workflow"], ["0", "copy-paste"]],
      href: "/commander#ia",
      cta: "Book a first call",
    },
    {
      kicker: "Answering your guests",
      title: ["Your guests get", "an answer, even at 11pm."],
      text: "Directions, opening hours, prices, availability: an assistant answers your guests day and night, from your own information. When it doesn't know, it hands over to you.",
      facts: [["from €790", "assistant on your website"], ["EN / FR", "and more languages if needed"]],
      href: "/commander#ia",
      cta: "Book a first call",
    },
    {
      id: "site",
      launch: true,
      kicker: "Your website",
      title: ["Your website live", "in 7 days."],
      text: "Choose an offer and pay a deposit online. Follow the build from your account, test the website on its preview address, and only pay the balance once you love it. Then hosting: €100 a year, domain name and updates included.",
      facts: [["from €490", "launch page"], ["7 days", "to go live"]],
      href: "/commander#web",
      cta: "Order my website",
    },
  ],
  night: {
    label: "Real examples",
    title: ["One ordinary", "night,", "hour by hour."],
    text: "Five businesses, what used to eat their time, and what now runs on its own.",
    before: "Before",
    fix: "What I set up",
    goal: "The goal",
    end: "What about your business?",
    endLink: "Take the free diagnostic.",
  },
  team: {
    label: "Who's behind it",
    title: ["A developer,", "not an agency."],
    lead: "Jérémy, founder of Alpentic. Four years of work where mistakes are expensive: algorithmic trading, decentralised finance, a platform with 40,000 users.",
    text: "Now based in Savoie, France, I bring that rigour to businesses in France and abroad. One person to deal with, available remotely, from the first call to going live.",
    career: [
      { y: "2025–26", r: "Full stack, consumer blockchain platform", l: "Lyon" },
      { y: "2024", r: "Full stack, decentralised exchange protocol", l: "Switzerland" },
      { y: "2020–23", r: "Backend, algorithmic trading fintech", l: "Lyon" },
      { y: "2019", r: "Smart contracts, blockchain startup", l: "Montreal" },
      { y: "2017–20", r: "École 42 (software engineering)", l: "Lyon" },
    ],
    project: "See the latest project: Atelier Felix",
  },
};

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = lang === "en" ? en : fr;
  const { cases } = contentFor(lang);

  return (
    <main className="overflow-x-clip">
      {/* ── Nuit : la scène 3D reste collée pendant le hero et les trois chapitres */}
      <div id="night" className="relative bg-ink text-chalk">
        <div className="sticky top-0 h-lvh w-full overflow-hidden">
          <div className="night-sky absolute inset-0" />
          <NightScene trackId="night" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink/80 to-transparent" />
        </div>

        <div className="relative -mt-[100lvh]">
          {/* Hero */}
          <header className="flex min-h-svh flex-col justify-end px-[var(--gutter)] pb-10 pt-28">
            <ProximityTitle lines={t.hero} className="t-display text-[clamp(2.1rem,9.2vw,5rem)] md:text-[clamp(3.6rem,6.9vw,8rem)]" />
            <div className="mt-10 grid grid-cols-12 items-end gap-x-[var(--gutter)] gap-y-8">
              <p className="hero-rise col-span-12 max-w-md text-lg leading-snug text-chalk/85 md:col-span-5">{t.intro}</p>
              <div className="hero-rise col-span-12 flex flex-wrap gap-3 [animation-delay:1.9s] md:col-span-7 md:justify-end">
                <Link href={lp(lang, "/commander/rendez-vous")} className="btn-amber">{t.ctaCall}</Link>
                <Link href={`${lp(lang, "/commander")}#web`} className="btn-ghost">{t.ctaSite}</Link>
              </div>
            </div>
          </header>

          {/* Journal : ce qui tourne tout seul pendant une nuit */}
          <section aria-label={t.logLabel} className="px-[var(--gutter)] pb-[18svh] pt-6">
            <div className="grid grid-cols-12 gap-x-[var(--gutter)]">
              <AgentLog locale={lang} className="col-span-12 rounded-[10px] bg-ink/70 p-5 backdrop-blur-md sm:col-span-8 md:col-span-5 lg:col-span-4" />
            </div>
          </section>

          {/* Chapitres : les automatisations (le cœur du métier), les réponses aux clients, le site */}
          {t.chapters.map((c, i) => (
            <section
              key={c.kicker}
              id={c.id}
              data-chapter={i + 1}
              className="flex min-h-[165lvh] flex-col justify-end px-[var(--gutter)] pb-[10svh] md:min-h-lvh md:justify-center md:pb-0"
            >
              <div className="chapter-card max-w-xl md:max-w-[min(40vw,36rem)]">
                <p className="t-label flex items-center gap-3 text-glacier">
                  <span className="tabular-nums text-signal">{i + 1}/3</span>
                  {c.kicker}
                </p>
                <h2 className="t-h2 mt-5">
                  <Lines lines={c.title} />
                </h2>
                <p data-fade className="mt-6 max-w-md text-chalk/80">{c.text}</p>
                <dl data-fade className="mt-8 grid max-w-md grid-cols-2 gap-x-[var(--gutter)] border-t border-chalk/15 pt-4">
                  {c.facts.map(([k, v]) => (
                    <div key={v}>
                      <dt className="font-serif text-[clamp(1.6rem,2.6vw,2.4rem)] leading-none tracking-[-0.03em]">{k}</dt>
                      <dd className="mt-2 text-sm text-glacier">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-8">
                  <ArrowLink href={lp(lang, c.href)}>{c.cta}</ArrowLink>
                </p>
                {/* Offre de lancement, en direct : absente une fois terminée */}
                {"launch" in c && c.launch && (
                  <div className="mt-8">
                    <Suspense fallback={null}>
                      <LaunchBanner locale={lang} tone="dark" />
                    </Suspense>
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* ── Une nuit : les cas concrets, heure par heure */}
      <section id="nuit" data-hscroll aria-label={t.night.label} className="relative bg-paper motion-reduce:overflow-x-auto">
        <div data-hscroll-track className="flex flex-col gap-[var(--gutter)] px-[var(--gutter)] py-[var(--section)] lg:h-svh lg:w-max lg:flex-row lg:items-stretch lg:py-[12svh]">
          <div className="flex shrink-0 flex-col justify-between lg:w-[34vw] lg:pr-[4vw]">
            <div>
              <p className="t-label text-muted">{t.night.label}</p>
              <h2 className="t-h2 mt-5">
                <Lines lines={t.night.title} />
              </h2>
            </div>
            <p data-fade className="mt-8 max-w-sm text-muted lg:mt-0">{t.night.text}</p>
          </div>

          {cases.map((c, i) => (
            <article key={c.who} className="night-card flex shrink-0 flex-col rounded-[10px] bg-chalk p-6 sm:p-8 lg:w-[30rem] xl:w-[34rem]">
              <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-5">
                <p className="font-serif text-[clamp(3rem,5vw,4.6rem)] leading-none tracking-[-0.05em] tabular-nums">{caseHours[i]}</p>
                <p className="text-right text-sm text-muted">
                  {c.who}
                  <br />
                  {c.size}
                </p>
              </div>
              <dl className="mt-6 flex flex-1 flex-col gap-5 text-[0.98rem]">
                <div>
                  <dt className="t-label text-muted">{t.night.before}</dt>
                  <dd className="mt-1.5">{c.before}</dd>
                </div>
                <div>
                  <dt className="t-label text-muted">{t.night.fix}</dt>
                  <dd className="mt-1.5">{c.fix}</dd>
                </div>
                <div className="mt-auto rounded-[8px] bg-ink p-4 text-chalk">
                  <dt className="t-label text-signal">{t.night.goal}</dt>
                  <dd className="mt-1.5">{c.goal}</dd>
                </div>
              </dl>
              <ul className="mt-5 flex flex-wrap gap-2 text-sm text-muted">
                {c.tools.map((tool) => (
                  <li key={tool} className="rounded-full border border-rule px-3 py-1">{tool}</li>
                ))}
              </ul>
            </article>
          ))}

          <div className="flex shrink-0 items-center lg:w-[28vw] lg:pl-[3vw]">
            <p className="t-h3 max-w-xs">
              {t.night.end}{" "}
              <a href="#diagnostic" className="link-u">{t.night.endLink}</a>
            </p>
          </div>
        </div>
      </section>

      {/* ── Diagnostic : un vrai agent, en direct */}
      <div className="bg-paper pb-[var(--section)]">
        <DiagnosticSection num="" locale={lang} />
      </div>

      {/* ── Qui est derrière */}
      <section id="equipe" className="bg-paper-2 px-[var(--gutter)] py-[var(--section)]">
        <div className="grid grid-cols-12 gap-x-[var(--gutter)] gap-y-14">
          <div className="col-span-12 lg:col-span-5">
            <p className="t-label text-muted">{t.team.label}</p>
            <h2 className="t-h2 mt-5">
              <Lines lines={t.team.title} />
            </h2>
            <div className="mt-10 aspect-[4/5] w-full max-w-[18rem] overflow-hidden rounded-[10px]">
              <PortraitScene label={lang === "en" ? "3D relief portrait of the founder, printed layer by layer" : undefined} />
            </div>
          </div>

          <div className="col-span-12 lg:col-span-6 lg:col-start-7 lg:pt-24">
            <p data-fade className="t-lead">{t.team.lead}</p>
            <p data-fade className="mt-8 max-w-lg text-muted">{t.team.text}</p>

            <ul className="mt-12 text-[0.95rem]">
              {t.team.career.map((c) => (
                <li key={c.y + c.r} className="grid grid-cols-[4.5rem_1fr_auto] gap-x-4 border-t border-rule py-3">
                  <span className="tabular-nums text-muted">{c.y}</span>
                  <span>{c.r}</span>
                  <span className="text-muted">{c.l}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-muted">TypeScript, Next.js, Node.js, Solidity, Docker, Claude Code</p>
            <p className="mt-10">
              <ArrowLink href={lp(lang, "/projets")}>{t.team.project}</ArrowLink>
            </p>
          </div>
        </div>
      </section>

      <SiteFooter locale={lang} />

      {/* Monté dans le même arbre que le contenu : les animations démarrent après son hydratation */}
      <Effects />
    </main>
  );
}
