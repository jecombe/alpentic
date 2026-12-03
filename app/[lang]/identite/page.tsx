import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Image from "next/image";
import { Logo, LogoMark, Wordmark } from "@/components/logo";
import SignatureBuilder from "@/components/signature-builder";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Identité",
  robots: { index: false },
};

const downloads = [
  { group: "Logo", items: [
    { f: "logo.svg", d: "Horizontal, encre (vectoriel)" },
    { f: "logo-white.svg", d: "Horizontal, blanc (vectoriel)" },
    { f: "logo.png", d: "Horizontal, encre, fond transparent" },
    { f: "logo-white.png", d: "Horizontal, blanc, fond transparent" },
    { f: "logo-mark.svg", d: "Symbole seul, encre" },
    { f: "logo-mark-white.svg", d: "Symbole seul, blanc" },
    { f: "logo-mark.png", d: "Symbole seul, fond transparent" },
    { f: "wordmark.svg", d: "Mot-symbole seul, encre" },
    { f: "wordmark-white.svg", d: "Mot-symbole seul, blanc" },
  ] },
  { group: "Réseaux et e-mail", items: [
    { f: "avatar.png", d: "Photo de profil 800 × 800 (LinkedIn, Google, Gmail, WhatsApp)" },
    { f: "linkedin-banner.png", d: "Bannière LinkedIn 1584 × 396" },
    { f: "email-banner.png", d: "Bannière de signature 1200 × 300 (affichée en 600 × 150)" },
    { f: "opengraph-image.png", d: "Image de partage 1200 × 630" },
    { f: "icon.svg", d: "Icône d'app, coins arrondis" },
  ] },
];

const colors = [
  { n: "Nuit", v: BRAND.ink, cls: "bg-ink text-chalk" },
  { n: "Neige", v: BRAND.paper, cls: "bg-paper border border-rule" },
  { n: "Phare", v: BRAND.amber, cls: "bg-signal" },
  { n: "Glacier", v: BRAND.glacier, cls: "bg-glacier" },
];

// Page interne, en français seulement
export default async function Identite({ params }: { params: Promise<{ lang: string }> }) {
  if ((await params).lang !== "fr") notFound();
  return (
    <main className="px-[var(--gutter)] pb-[var(--section)] pt-36 sm:pt-44">
      <p className="t-label text-muted">(—) Identité</p>
      <h1 className="t-h1 mt-6">La trace</h1>
      <p className="mt-8 max-w-xl text-lg text-muted">
        Trois lignes de crête, comme les courbes de niveau de la montagne. La plus proche n&apos;est pas finie :
        le phare ambre est en train de la tracer, de nuit, pendant que tout le monde dort. Le même phare
        remplace le point du i.
      </p>

      {/* Logo principal */}
      <section className="mt-20 border-t border-rule pt-3">
        <p className="t-label">(A) Logo</p>
        <div className="mt-8 grid gap-[var(--gutter)] md:grid-cols-2">
          <div className="flex h-60 items-center justify-center rounded-[6px] bg-chalk px-6">
            <Logo className="text-[clamp(2.4rem,6vw,4rem)] text-ink" />
          </div>
          <div className="flex h-60 items-center justify-center rounded-[6px] bg-ink px-6">
            <Logo className="text-[clamp(2.4rem,6vw,4rem)] text-chalk" />
          </div>
          <div className="flex h-44 items-center justify-center gap-10 rounded-[6px] bg-paper-2">
            <LogoMark className="h-20 w-auto text-ink" />
            <Wordmark className="h-10 w-auto text-ink" />
          </div>
          {/* Tailles réelles */}
          <div className="flex h-44 items-center justify-around rounded-[6px] bg-chalk px-4 text-ink">
            <Logo className="text-[1.1rem]" />
            <LogoMark className="h-8 w-auto" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/icon.svg" alt="" className="h-4 w-4" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/icon.svg" alt="" className="h-14 w-14" />
          </div>
        </div>
        <ul className="mt-8 grid max-w-3xl gap-2 text-muted sm:grid-cols-2">
          <li>— Laisser autour du logo une marge au moins égale à la hauteur du symbole.</li>
          <li>— Ne pas changer les couleurs, ni l&apos;ordre des crêtes.</li>
          <li>— Sous 24 px, utiliser le symbole seul (icône).</li>
          <li>— Le phare reste toujours ambre.</li>
        </ul>
      </section>

      {/* Couleurs */}
      <section className="mt-24 border-t border-rule pt-3">
        <p className="t-label">(B) Couleurs</p>
        <div className="mt-8 grid grid-cols-2 gap-[var(--gutter)] md:grid-cols-4">
          {colors.map((c) => (
            <div key={c.n}>
              <div className={`h-28 rounded-[6px] ${c.cls}`} />
              <p className="mt-3">{c.n}</p>
              <p className="t-label text-muted">{c.v}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-muted">Typographie : Archivo (Google Fonts), élargie pour les titres.</p>
      </section>

      {/* Signature e-mail */}
      <section id="signature" className="mt-24 scroll-mt-20 border-t border-rule pt-3">
        <p className="t-label">(C) Signature e-mail</p>
        <h2 className="t-h2 mt-8">Votre signature Gmail</h2>
        <p className="mt-5 max-w-2xl text-muted">
          Remplissez, cliquez sur « Copier la signature », puis dans Gmail : ⚙ Paramètres › Voir tous les
          paramètres › Signature › Créer, et collez. Les images sont chargées depuis alpentic.com : le site
          doit être en ligne pour qu&apos;elles s&apos;affichent chez vos destinataires.
        </p>
        <div className="mt-10">
          <SignatureBuilder />
        </div>
      </section>

      {/* Visuels */}
      <section className="mt-24 border-t border-rule pt-3">
        <p className="t-label">(D) Visuels</p>
        <div className="mt-8 grid grid-cols-12 gap-[var(--gutter)]">
          <figure className="col-span-12">
            <Image src="/brand/linkedin-banner.png" alt="Bannière LinkedIn Alpentic" width={1584} height={396} className="w-full rounded-[6px]" />
            <figcaption className="t-label mt-2 text-muted">Bannière LinkedIn · le bas gauche est caché par la photo de profil</figcaption>
          </figure>
          <figure className="col-span-12 md:col-span-7">
            <Image src="/brand/opengraph-image.png" alt="Image de partage Alpentic" width={1200} height={630} className="w-full rounded-[6px]" />
            <figcaption className="t-label mt-2 text-muted">Image de partage (liens envoyés sur WhatsApp, LinkedIn, iMessage…)</figcaption>
          </figure>
          <figure className="col-span-6 md:col-span-3">
            <Image src="/brand/avatar.png" alt="Photo de profil Alpentic" width={800} height={800} className="w-full rounded-full" />
            <figcaption className="t-label mt-2 text-muted">Photo de profil</figcaption>
          </figure>
        </div>
      </section>

      {/* Téléchargements */}
      <section className="mt-24 border-t border-rule pt-3">
        <p className="t-label">(E) Fichiers</p>
        <div className="mt-8 grid gap-x-[var(--gutter)] gap-y-12 md:grid-cols-2">
          {downloads.map((g) => (
            <div key={g.group}>
              <h3 className="t-h3">{g.group}</h3>
              <ul className="mt-5 border-b border-rule">
                {g.items.map((i) => (
                  <li key={i.f} className="border-t border-rule">
                    <a href={`/brand/${i.f}`} download className="flex items-baseline justify-between gap-4 py-3 hover:pl-1">
                      <span>{i.d}</span>
                      <span className="t-label shrink-0 text-muted">{i.f} ↓</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
