import NightScene from "@/components/night-scene";
import ProximityTitle from "@/components/proximity-title";
import AgentLog from "@/components/agent-log";
import PortraitScene from "@/components/portrait-scene";
import Effects from "@/components/effects";
import SiteFooter from "@/components/site-footer";
import DiagnosticSection from "@/components/diagnostic-section";
import { ArrowLink, Lines } from "@/components/ui";
import { cases } from "@/lib/content";
import { caseHours } from "@/lib/night";

// Les trois formes que prend la nuée de points, dans l'ordre du scroll
const chapters = [
  {
    kicker: "Le site",
    title: ["Un site qui réserve,", "vend et répond."],
    text: "Rapide, en français et en anglais, pensé pour le téléphone. Réservations, paiement, fiche Google : il travaille même quand la boutique est fermée.",
    facts: [["dès 490 €", "page de lancement"], ["1 semaine", "pour une première mise en ligne"]],
    href: "/web-ia#web",
    cta: "Les offres site web",
  },
  {
    kicker: "L'agent",
    title: ["Un agent IA", "formé sur vos infos."],
    text: "Navettes, forfaits, horaires, tarifs : il répond à vos clients jour et nuit à partir de vos documents, pas d'internet. Quand il ne sait pas, il vous passe la main.",
    facts: [["dès 790 €", "assistant sur votre site"], ["FR / EN", "et d'autres langues si besoin"]],
    href: "/web-ia#ia",
    cta: "Les offres IA",
  },
  {
    kicker: "Les automatisations",
    title: ["Vos outils se passent", "l'info tout seuls."],
    text: "Formulaire, devis, relance, facture : chaque demande traverse vos logiciels sans ressaisie. Je relie ce que vous avez déjà avec Make, n8n ou du code sur mesure.",
    facts: [["dès 490 €", "par workflow"], ["0", "copier-coller"]],
    href: "/web-ia#exemples",
    cta: "Exemples concrets",
  },
];

const career = [
  { y: "2025–26", r: "Full stack, plateforme blockchain grand public", l: "Lyon" },
  { y: "2024", r: "Full stack, protocole d'échange décentralisé", l: "Suisse" },
  { y: "2020–23", r: "Backend, fintech de trading algorithmique", l: "Lyon" },
  { y: "2019", r: "Smart contracts, startup blockchain", l: "Montréal" },
  { y: "2017–20", r: "École 42", l: "Lyon" },
];

export default function Home() {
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
            <ProximityTitle
              lines={["Vos clients", "écrivent à 23h.", "Vos agents", "répondent."]}
              className="t-display text-[clamp(2.7rem,11.4vw,5rem)] md:text-[clamp(3.6rem,6.9vw,8rem)]"
            />
            <div className="mt-10 grid grid-cols-12 items-end gap-x-[var(--gutter)] gap-y-8">
              <p className="hero-rise col-span-12 max-w-md text-lg leading-snug text-chalk/85 md:col-span-5">
                Alpentic conçoit des sites web, des agents IA et des automatisations pour les
                entreprises de Savoie. Basé à Bourg-Saint-Maurice.
              </p>
              <div className="hero-rise col-span-12 flex flex-wrap gap-3 [animation-delay:1.9s] md:col-span-7 md:justify-end">
                <a href="#diagnostic" className="btn-amber">Faire le diagnostic gratuit</a>
                <a href="#site" className="btn-ghost">Voir ce que je construis</a>
              </div>
            </div>
          </header>

          {/* Journal : ce que font des agents pendant une nuit de saison */}
          <section aria-label="Journal des agents" className="px-[var(--gutter)] pb-[18svh] pt-6">
            <div className="grid grid-cols-12 gap-x-[var(--gutter)]">
              <AgentLog className="col-span-12 rounded-[10px] bg-ink/70 p-5 backdrop-blur-md sm:col-span-8 md:col-span-5 lg:col-span-4" />
            </div>
          </section>

          {/* Chapitres : site, agent, automatisations */}
          {chapters.map((c, i) => (
            <section
              key={c.kicker}
              id={i === 0 ? "site" : undefined}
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
                  <ArrowLink href={c.href}>{c.cta}</ArrowLink>
                </p>
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* ── Une nuit de saison : les cas concrets, heure par heure */}
      <section id="nuit" data-hscroll aria-label="Exemples concrets" className="relative bg-paper motion-reduce:overflow-x-auto">
        <div data-hscroll-track className="flex flex-col gap-[var(--gutter)] px-[var(--gutter)] py-[var(--section)] lg:h-svh lg:w-max lg:flex-row lg:items-stretch lg:py-[12svh]">
          <div className="flex shrink-0 flex-col justify-between lg:w-[34vw] lg:pr-[4vw]">
            <div>
              <p className="t-label text-muted">Exemples concrets</p>
              <h2 className="t-h2 mt-5">
                <Lines lines={["Une nuit", "de saison,", "heure par heure."]} />
              </h2>
            </div>
            <p data-fade className="mt-8 max-w-sm text-muted lg:mt-0">
              Cinq métiers de la vallée, ce qui leur prenait du temps, et ce que l&apos;agent fait
              maintenant à leur place.
            </p>
          </div>

          {cases.map((c, i) => (
            <article
              key={c.who}
              className="night-card flex shrink-0 flex-col rounded-[10px] bg-chalk p-6 sm:p-8 lg:w-[30rem] xl:w-[34rem]"
            >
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
                  <dt className="t-label text-muted">Avant</dt>
                  <dd className="mt-1.5">{c.before}</dd>
                </div>
                <div>
                  <dt className="t-label text-muted">Ce que je mets en place</dt>
                  <dd className="mt-1.5">{c.fix}</dd>
                </div>
                <div className="mt-auto rounded-[8px] bg-ink p-4 text-chalk">
                  <dt className="t-label text-signal">Résultat visé</dt>
                  <dd className="mt-1.5">{c.goal}</dd>
                </div>
              </dl>
              <ul className="mt-5 flex flex-wrap gap-2 text-sm text-muted">
                {c.tools.map((t) => (
                  <li key={t} className="rounded-full border border-rule px-3 py-1">{t}</li>
                ))}
              </ul>
            </article>
          ))}

          <div className="flex shrink-0 items-center lg:w-[28vw] lg:pl-[3vw]">
            <p className="t-h3 max-w-xs">
              Et votre métier ?{" "}
              <a href="#diagnostic" className="link-u">Posez la question à l&apos;agent.</a>
            </p>
          </div>
        </div>
      </section>

      {/* ── Diagnostic : un vrai agent, en direct */}
      <div className="bg-paper pb-[var(--section)]">
        <DiagnosticSection num="" />
      </div>

      {/* ── Qui est derrière */}
      <section id="equipe" className="bg-paper-2 px-[var(--gutter)] py-[var(--section)]">
        <div className="grid grid-cols-12 gap-x-[var(--gutter)] gap-y-14">
          <div className="col-span-12 lg:col-span-5">
            <p className="t-label text-muted">Qui est derrière</p>
            <h2 className="t-h2 mt-5">
              <Lines lines={["Un développeur,", "pas une agence."]} />
            </h2>
            <div className="mt-10 aspect-[4/5] w-full max-w-[18rem] overflow-hidden rounded-[10px]">
              <PortraitScene />
            </div>
          </div>

          <div className="col-span-12 lg:col-span-6 lg:col-start-7 lg:pt-24">
            <p data-fade className="t-lead">
              Jérémy, fondateur d&apos;Alpentic. Quatre ans de missions où une erreur coûte cher :
              trading algorithmique, finance décentralisée, une plateforme à 40 000 utilisateurs.
            </p>
            <p data-fade className="mt-8 max-w-lg text-muted">
              Aujourd&apos;hui à Bourg-Saint-Maurice, je mets cette rigueur au service des
              entreprises de Savoie. Un seul interlocuteur, qui se déplace et qui connaît votre
              saison.
            </p>

            <ul className="mt-12 text-[0.95rem]">
              {career.map((c) => (
                <li key={c.y + c.r} className="grid grid-cols-[4.5rem_1fr_auto] gap-x-4 border-t border-rule py-3">
                  <span className="tabular-nums text-muted">{c.y}</span>
                  <span>{c.r}</span>
                  <span className="text-muted">{c.l}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-muted">TypeScript, Next.js, Node.js, Solidity, Docker, Claude Code</p>
            <p className="mt-10">
              <ArrowLink href="/projets">Voir le dernier projet : Atelier Felix</ArrowLink>
            </p>
          </div>
        </div>
      </section>

      <SiteFooter />

      {/* Monté dans le même arbre que le contenu : les animations démarrent après son hydratation */}
      <Effects />
    </main>
  );
}
