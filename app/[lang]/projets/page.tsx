import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Effects from "@/components/effects";
import SiteFooter from "@/components/site-footer";
import { ArrowLink, Label, PageHero, SectionHead } from "@/components/ui";
import { alternates, isLocale } from "@/lib/i18n";

const fr = {
  metaTitle: "Projets",
  metaDescription: "Projets réalisés par Alpentic : sites web, intégrations IA et automatisations.",
  label: "Projets",
  title: ["Projets", "réalisés"],
  intro: "Ce que j'ai livré pour des entreprises savoyardes. La liste s'allonge au fil des saisons.",
  see: "Voir",
  alt: "Vallée de sapins dans la brume, image d'accueil du site Atelier Felix",
  facts: [
    ["Client", "Atelier de couture sur mesure"],
    ["Lieu", "Séez"],
    ["Réalisation", "Site vitrine"],
    ["Techno", "Next.js"],
  ],
  next: { label: "À venir", slot: "Une place libre", title: "Le prochain,", em: "c'est le vôtre ?", cta: "Parlons-en" },
};

const en: typeof fr = {
  metaTitle: "Work",
  metaDescription: "Projects delivered by Alpentic: websites, AI integrations and automations in the French Alps.",
  label: "Work",
  title: ["Selected", "work"],
  intro: "What I've delivered for businesses in Savoie. The list grows season after season.",
  see: "View",
  alt: "Pine valley in the mist, hero image of the Atelier Felix website",
  facts: [
    ["Client", "Bespoke tailoring studio"],
    ["Location", "Séez"],
    ["Delivered", "Business website"],
    ["Stack", "Next.js"],
  ],
  next: { label: "Coming up", slot: "One slot open", title: "The next one,", em: "could be yours?", cta: "Let's talk" },
};

export async function generateMetadata({ params }: PageProps<"/[lang]/projets">): Promise<Metadata> {
  const { lang } = await params;
  const t = lang === "en" ? en : fr;
  return { title: t.metaTitle, description: t.metaDescription, alternates: alternates("/projets", isLocale(lang) ? lang : "fr") };
}

export default async function Projets({ params }: PageProps<"/[lang]/projets">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = lang === "en" ? en : fr;
  return (
    <main className="overflow-x-clip">
      <PageHero num="03" label={t.label} title={t.title} intro={t.intro} />

      <section className="px-[var(--gutter)] pb-[var(--section)]">
        <SectionHead num="01" label="Atelier Felix" meta="2026" />
        <a href="https://atelier-felix.com" target="_blank" rel="noopener" data-cursor={t.see} className="group mt-10 block">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[6px] sm:aspect-[16/8]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img data-scale-in src="https://atelier-felix.com/images/vallee.jpg" alt={t.alt} className="absolute inset-0 h-full w-full object-cover" />
          </div>
        </a>
        <div className="mt-6 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-6">
          <h2 className="t-h1 col-span-12 md:col-span-6">Atelier Felix</h2>
          <dl className="col-span-12 grid grid-cols-2 gap-x-[var(--gutter)] gap-y-5 md:col-span-6">
            {t.facts.map(([k, v]) => (
              <div key={k} className="border-t border-rule pt-3">
                <dt className="t-label text-muted">{k}</dt>
                <dd className="mt-1">{v}</dd>
              </div>
            ))}
            <p className="col-span-2 mt-2">
              <ArrowLink href="https://atelier-felix.com" external>
                atelier-felix.com
              </ArrowLink>
            </p>
          </dl>
        </div>
      </section>

      <section className="px-[var(--gutter)] pb-[var(--section)]">
        <SectionHead num="02" label={t.next.label} meta="2026" />
        <a href="#contact" className="row-fill group mt-10 block border-y border-rule px-2 py-16 text-center sm:py-24">
          <Label>{t.next.slot}</Label>
          <p className="t-h1 mt-6">
            {t.next.title} <em>{t.next.em}</em>
          </p>
          <p className="mt-8">
            <span className="link-u">{t.next.cta}</span> ↗
          </p>
        </a>
      </section>

      <SiteFooter locale={lang} />
      <Effects />
    </main>
  );
}
