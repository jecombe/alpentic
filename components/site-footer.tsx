import Link from "next/link";
import LocalTime from "@/components/local-time";
import { Wordmark } from "@/components/logo";
import { Lines, RoundButton } from "@/components/ui";
import { EMAIL } from "@/lib/content";
import { lp, type Locale } from "@/lib/i18n";

const T = {
  fr: {
    title: ["Un site à refaire,", "une tâche à automatiser ?", "Écrivez-moi."],
    button: ["Écrire", "un message"],
    subject: "Nouveau%20projet",
    columns: [
      { q: "Un site, une tâche à automatiser ?", label: "Écrivez-moi", mail: "Nouveau%20projet", value: EMAIL },
      { q: "Pas sûr de ce qu'il vous faut ?", label: "Faites le diagnostic gratuit", page: "/diagnostic", value: "Appel découverte offert" },
      { q: "Passer à l'atelier ?", label: "Sur rendez-vous", mail: "Rendez-vous", value: "Bourg-Saint-Maurice" },
    ],
    footer: "Pied de page",
    links: [["/", "Accueil"], ["/commander", "Créer mon site"], ["/web-ia", "Offres"], ["/diagnostic", "Diagnostic"], ["/projets", "Projets"], ["/automatisation-ia-savoie", "Automatisation IA en Savoie"]],
    time: "Heure locale",
  },
  en: {
    title: ["A website to rebuild,", "a task to automate?", "Get in touch."],
    button: ["Send", "a message"],
    subject: "New%20project",
    columns: [
      { q: "A website, a task to automate?", label: "Email me", mail: "New%20project", value: EMAIL },
      { q: "Not sure what you need?", label: "Take the free diagnostic", page: "/diagnostic", value: "Free discovery call" },
      { q: "Drop by the studio?", label: "By appointment", mail: "Meeting", value: "Bourg-Saint-Maurice" },
    ],
    footer: "Footer",
    links: [["/", "Home"], ["/commander", "Get a website"], ["/web-ia", "Offers"], ["/diagnostic", "Diagnostic"], ["/projets", "Work"], ["/automatisation-ia-savoie", "AI automation in Savoie"]],
    time: "Local time",
  },
};

export default function SiteFooter({ locale }: { locale: Locale }) {
  const t = T[locale];
  return (
    <footer id="contact" className="bg-ink px-[var(--gutter)] pb-6 pt-[var(--section)] text-chalk">
      <div className="grid grid-cols-12 items-end gap-x-[var(--gutter)] gap-y-12">
        <h2 className="t-h1 col-span-12 md:col-span-9">
          <Lines lines={[t.title[0], t.title[1], <em key="e">{t.title[2]}</em>]} />
        </h2>
        <div className="col-span-12 flex md:col-span-3 md:justify-end">
          <RoundButton href={`mailto:${EMAIL}?subject=${t.subject}`} tone="signal" size="lg">
            {t.button[0]}
            <br />
            {t.button[1]}
          </RoundButton>
        </div>
      </div>

      <div className="mt-[calc(var(--section)*0.7)] grid grid-cols-12 gap-x-[var(--gutter)] gap-y-10">
        {t.columns.map((c) => (
          <div key={c.q} className="col-span-12 border-t border-chalk/20 pt-4 sm:col-span-4">
            <p className="t-label text-chalk/50">{c.q}</p>
            <p className="mt-6 text-sm text-chalk/60">{c.label}</p>
            <a href={c.page ? lp(locale, c.page) : `mailto:${EMAIL}?subject=${c.mail}`} className="link-u mt-1 inline-block text-lg">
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
        <nav aria-label={t.footer} className="flex flex-wrap gap-5">
          {t.links.map(([href, label]) => (
            <Link key={href} href={lp(locale, href!)} className="hover:text-chalk">
              {label}
            </Link>
          ))}
        </nav>
        <p>
          {t.time} <LocalTime />
        </p>
      </div>
    </footer>
  );
}
