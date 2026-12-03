import Link from "next/link";
import LocalTime from "@/components/local-time";
import { Wordmark } from "@/components/logo";
import { Lines, RoundButton } from "@/components/ui";
import { EMAIL } from "@/lib/content";

const columns = [
  { q: "Un site, un projet IA ?", label: "Écrivez-moi", href: `mailto:${EMAIL}?subject=Nouveau%20projet`, value: EMAIL },
  { q: "Pas sûr de ce qu'il vous faut ?", label: "Faites le diagnostic IA", href: "/diagnostic", value: "Appel découverte offert" },
  { q: "Passer à l'atelier ?", label: "Sur rendez-vous", href: `mailto:${EMAIL}?subject=Rendez-vous`, value: "Bourg-Saint-Maurice" },
];

export default function SiteFooter() {
  return (
    <footer id="contact" className="bg-ink px-[var(--gutter)] pb-6 pt-[var(--section)] text-chalk">
      <div className="grid grid-cols-12 items-end gap-x-[var(--gutter)] gap-y-12">
        <h2 className="t-h1 col-span-12 md:col-span-9">
          <Lines lines={["Un site à refaire,", "une tâche à automatiser ?", <em key="e">Écrivez-moi.</em>]} />
        </h2>
        <div className="col-span-12 flex md:col-span-3 md:justify-end">
          <RoundButton href={`mailto:${EMAIL}?subject=Nouveau%20projet`} tone="signal" size="lg">
            Écrire
            <br />
            un message
          </RoundButton>
        </div>
      </div>

      <div className="mt-[calc(var(--section)*0.7)] grid grid-cols-12 gap-x-[var(--gutter)] gap-y-10">
        {columns.map((c) => (
          <div key={c.q} className="col-span-12 border-t border-chalk/20 pt-4 sm:col-span-4">
            <p className="t-label text-chalk/50">{c.q}</p>
            <p className="mt-6 text-sm text-chalk/60">{c.label}</p>
            <a href={c.href} className="link-u mt-1 inline-block text-lg">
              {c.value}
            </a>
          </div>
        ))}
      </div>

      {/* Mot-symbole pleine largeur, le point du i en phare ambre */}
      <div data-parallax="-0.12" className="mt-[calc(var(--section)*0.6)] select-none">
        <Wordmark className="block h-auto w-full" />
      </div>

      <div className="t-label mt-8 flex flex-wrap justify-between gap-4 border-t border-chalk/20 pt-4 text-chalk/50">
        <p>© 2026 Alpentic</p>
        <nav aria-label="Pied de page" className="flex flex-wrap gap-5">
          <Link href="/" className="hover:text-chalk">Accueil</Link>
          <Link href="/web-ia" className="hover:text-chalk">Web & IA</Link>
          <Link href="/diagnostic" className="hover:text-chalk">Diagnostic IA</Link>
          <Link href="/projets" className="hover:text-chalk">Projets</Link>
        </nav>
        <p>
          Heure locale <LocalTime />
        </p>
      </div>
    </footer>
  );
}
