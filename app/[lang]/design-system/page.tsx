import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Effects from "@/components/effects";
import { Accordion, ArrowLink, Label, Lines, PriceList, RoundButton, SectionHead, Statement } from "@/components/ui";
import { webOffers } from "@/lib/content";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false },
};

const colors = [
  { name: "paper", value: "#f2eee6", cls: "bg-paper", note: "Fond" },
  { name: "paper-2", value: "#e8e2d6", cls: "bg-paper-2", note: "Panneaux" },
  { name: "chalk", value: "#fbf9f5", cls: "bg-chalk", note: "Clair" },
  { name: "ink", value: "#121211", cls: "bg-ink", note: "Texte" },
  { name: "muted", value: "#6e695f", cls: "bg-muted", note: "Secondaire" },
  { name: "signal", value: "#ff4d1a", cls: "bg-signal", note: "Un seul accent" },
];

const type = [
  { cls: "t-display", name: "Display", sample: "Couche par couche" },
  { cls: "t-h1", name: "H1", sample: "Un café, une idée" },
  { cls: "t-h2", name: "H2", sample: "Trois métiers, un seul contact" },
  { cls: "t-h3", name: "H3", sample: "Site vitrine" },
  { cls: "t-lead", name: "Lead", sample: "Je fais marcher les logiciels que vous payez déjà." },
  { cls: "text-[1.0625rem]", name: "Body", sample: "Rapide, soigné, facile à mettre à jour. En français et en anglais." },
  { cls: "t-label", name: "Label", sample: "(01) Approche · Tarifs HT" },
];

// Page interne, en français seulement
export default async function DesignSystem({ params }: { params: Promise<{ lang: string }> }) {
  if ((await params).lang !== "fr") notFound();
  return (
    <main className="overflow-x-clip px-[var(--gutter)] pb-[var(--section)] pt-36">
      <Label>(DS) Alpentic, v2</Label>
      <h1 className="t-display mt-6">
        <Lines now lines={["Design", <em key="e" className="text-signal">system.</em>]} />
      </h1>
      <p className="mt-10 max-w-xl text-lg">
        Papier, encre et un seul signal. Une serif fine pour la voix, une grotesque pour
        l&apos;information, une mono pour les détails. Détails dans <code className="font-mono text-sm">DESIGN.md</code>.
      </p>

      <section className="pt-[var(--section)]">
        <SectionHead num="01" label="Couleurs" meta={`(${colors.length})`} />
        <ul className="mt-10 grid grid-cols-2 gap-x-[var(--gutter)] gap-y-8 md:grid-cols-6">
          {colors.map((c) => (
            <li key={c.name}>
              <div className={`aspect-square rounded-[6px] border border-rule ${c.cls}`} />
              <p className="mt-3">{c.name}</p>
              <Label>
                {c.value} · {c.note}
              </Label>
            </li>
          ))}
        </ul>
      </section>

      <section className="pt-[var(--section)]">
        <SectionHead num="02" label="Typographie" meta="Newsreader · Schibsted Grotesk · Geist Mono" />
        <ul className="mt-6">
          {type.map((t) => (
            <li key={t.name} className="grid grid-cols-12 items-baseline gap-x-[var(--gutter)] border-b border-rule py-8">
              <Label className="col-span-12 mb-3 md:col-span-2 md:mb-0">
                {t.name} · .{t.cls}
              </Label>
              <p className={`col-span-12 md:col-span-10 ${t.cls}`}>{t.sample}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="pt-[var(--section)]">
        <SectionHead num="03" label="Grille" meta="12 colonnes" />
        <div className="mt-10 grid h-40 grid-cols-12 gap-x-[var(--gutter)]">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="flex items-end bg-signal/15 p-1">
              <Label>{i + 1}</Label>
            </div>
          ))}
        </div>
      </section>

      <section className="pt-[var(--section)]">
        <SectionHead num="04" label="Composants" />
        <div className="mt-10 space-y-20">
          <div>
            <Label className="mb-6">Statement</Label>
            <Statement text="Vos logiciels ont déjà de l'IA. Personne n'a le temps de la régler. Je m'en occupe." />
          </div>
          <div className="flex flex-wrap items-center gap-10">
            <div>
              <Label className="mb-4">ArrowLink</Label>
              <ArrowLink href="/web-ia">Les offres IA</ArrowLink>
            </div>
            <div>
              <Label className="mb-4">RoundButton · ink / signal</Label>
              <div className="flex gap-6">
                <RoundButton href="#contact">Parlons-en</RoundButton>
                <RoundButton href="#contact" tone="signal">
                  Écrire
                </RoundButton>
              </div>
            </div>
          </div>
          <div>
            <Label className="mb-6">PriceList</Label>
            <PriceList offers={webOffers.slice(0, 2)} />
          </div>
          <div>
            <Label className="mb-6">Accordion</Label>
            <Accordion items={[{ q: "Pourquoi une seule couleur ?", a: "Parce qu'un accent n'en est un que s'il est rare." }]} />
          </div>
          <div>
            <Label className="mb-6">Ligne d&apos;index (survol)</Label>
            <a href="#" className="row-fill grid grid-cols-12 items-baseline gap-x-[var(--gutter)] border-y border-rule py-7">
              <span className="t-label col-span-2 text-muted">(01)</span>
              <span className="t-h2 col-span-7">Sites web</span>
              <span className="t-label col-span-3 text-right">dès 490 €</span>
            </a>
          </div>
        </div>
      </section>

      <Effects />
    </main>
  );
}
