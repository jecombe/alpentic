import type { Metadata } from "next";
import Effects from "@/components/effects";
import SiteFooter from "@/components/site-footer";
import { ArrowLink, Label, PageHero, SectionHead } from "@/components/ui";

export const metadata: Metadata = {
  title: "Projets",
  description: "Projets réalisés par Alpentic : sites web, intégrations IA et automatisations.",
};

export default function Projets() {
  return (
    <main className="overflow-x-clip">
      <PageHero
        num="03"
        label="Projets"
        title={["Projets", "réalisés"]}
        intro="Ce que j'ai livré pour des entreprises savoyardes. La liste s'allonge au fil des saisons."
      />

      <section className="px-[var(--gutter)] pb-[var(--section)]">
        <SectionHead num="01" label="Atelier Felix" meta="2026" />
        <a href="https://atelier-felix.com" target="_blank" rel="noopener" data-cursor="Voir" className="group mt-10 block">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[6px] sm:aspect-[16/8]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              data-scale-in
              src="https://atelier-felix.com/images/vallee.jpg"
              alt="Vallée de sapins dans la brume, image d'accueil du site Atelier Felix"
              className="absolute inset-0 h-full w-full object-cover"
            />
          </div>
        </a>
        <div className="mt-6 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-6">
          <h2 className="t-h1 col-span-12 md:col-span-6">Atelier Felix</h2>
          <dl className="col-span-12 grid grid-cols-2 gap-x-[var(--gutter)] gap-y-5 md:col-span-6">
            {[
              ["Client", "Atelier de couture sur mesure"],
              ["Lieu", "Séez"],
              ["Réalisation", "Site vitrine"],
              ["Techno", "Next.js"],
            ].map(([k, v]) => (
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
        <SectionHead num="02" label="À venir" meta="2026" />
        <a href="#contact" className="row-fill group mt-10 block border-y border-rule px-2 py-16 text-center sm:py-24">
          <Label>Une place libre</Label>
          <p className="t-h1 mt-6">
            Le prochain, <em>c&apos;est le vôtre ?</em>
          </p>
          <p className="mt-8">
            <span className="link-u">Parlons-en</span> ↗
          </p>
        </a>
      </section>

      <SiteFooter />
      <Effects />
    </main>
  );
}
