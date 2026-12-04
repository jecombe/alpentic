import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BellRinging, ChatsCircle, FileText, MapPin, Receipt, Star } from "@phosphor-icons/react/ssr";
import { AutomationFlow } from "@/components/diagrams";
import Effects from "@/components/effects";
import SiteFooter from "@/components/site-footer";
import { Accordion, ArrowLink, Lines, PageHero, SectionHead } from "@/components/ui";
import { alternates, isLocale, lp, type Locale } from "@/lib/i18n";
import { absolute, jsonLd, SAVOIE_CITIES } from "@/lib/seo";

// Page locale : la seule qui parle franchement d'IA et de Savoie, pour les recherches
// « automatisation IA Savoie », « création site web Annecy »… L'accueil reste tourné vers tous.

const ICONS = [ChatsCircle, FileText, BellRinging, Receipt, Star];

const fr = {
  metaTitle: "Automatisation IA et sites web en Savoie et Haute-Savoie",
  metaDescription:
    "Automatisation IA des tâches répétitives et création de sites web pour les entreprises de Savoie et Haute-Savoie : Chambéry, Annecy, Albertville, Aix-les-Bains, Thonon, Chamonix. Devis gratuit.",
  label: "Savoie & Haute-Savoie",
  title: ["Automatisation IA", "en Savoie."],
  intro:
    "Alpentic automatise les tâches répétitives des entreprises de Savoie et de Haute-Savoie, et crée leurs sites web en 7 jours. Un studio basé en Savoie : on se parle en visio, et je viens sur place quand c'est utile.",
  whatLabel: "Ce que j'automatise",
  whatTitle: ["Les tâches qui reviennent", "chaque semaine."],
  what: [
    ["Les réponses aux clients", "Questions sur les horaires, les tarifs, l'accès ou les disponibilités : un assistant répond à partir de vos propres informations, en français et en anglais, et vous passe la main quand il ne sait pas."],
    ["Les devis", "La demande arrive par votre site, un mail ou un message : le devis est préparé à partir de votre grille de prix, vous n'avez plus qu'à le valider."],
    ["Les relances", "Devis sans réponse, factures impayées, rendez-vous à confirmer : les relances partent au bon moment, sans que vous ayez à y penser."],
    ["Les factures", "Une prestation terminée devient une facture envoyée et suivie, sans ressaisie dans votre logiciel."],
    ["Les avis et les réservations", "Les réservations arrivent directement dans votre planning, et chaque avis Google reçoit un brouillon de réponse à valider."],
  ],
  howLabel: "Comment ça marche",
  how: "L'IA fait le tri, la lecture et la rédaction ; les automatisations relient vos outils entre eux. Je pars des logiciels que vous utilisez déjà (agenda, logiciel de devis, boîte mail, outil de réservation) plutôt que de vous en vendre un nouveau.",
  whoLabel: "Pour qui",
  who: ["Hôtels, gîtes et conciergeries", "Restaurants et bars", "Artisans du bâtiment", "Commerces et boutiques", "Agences immobilières", "Professions libérales et cabinets"],
  whereLabel: "Où j'interviens",
  whereTitle: ["Toute la Savoie,", "et au-delà."],
  where:
    "En Savoie et en Haute-Savoie, de Chambéry à Annecy, d'Albertville à Thonon. L'essentiel se fait à distance : un premier appel, un devis, puis le suivi en visio ou par message. Pour régler une installation ou former votre équipe, je me déplace dans les deux départements. Et je travaille aussi avec des entreprises partout en France.",
  citiesLabel: "Villes desservies",
  siteLabel: "Votre site",
  siteTitle: "Besoin d'abord d'un site ?",
  siteText: "Votre site est en ligne en 7 jours : vous réglez un acompte, vous testez le site sur son aperçu, et vous payez le solde quand il vous plaît.",
  siteCta: "Commander mon site",
  faqLabel: "Questions fréquentes",
  faq: [
    { q: "Faut-il changer de logiciels ?", a: "Non. Je pars de ce que vous utilisez déjà et je relie vos outils entre eux. Je ne propose un nouvel outil que s'il vous fait vraiment gagner du temps." },
    { q: "Combien coûte une automatisation ?", a: "Une automatisation démarre à 490 € par workflow, un assistant sur votre site à 790 €. Le premier appel est offert, et vous recevez un devis chiffré avant tout engagement." },
    { q: "Y a-t-il des frais chaque mois ?", a: "Seulement les frais d'usage des outils : l'IA et des services comme Make ou Zapier se paient à l'usage, directement sur votre compte, au prix du fournisseur. Le plus souvent 10 à 50 € par mois, estimés dans le devis. Chaque automatisation est garantie 30 jours ; ensuite, la maintenance (dès 49 € par mois) est facultative." },
    { q: "Et mes données ?", a: "Les automatisations travaillent à partir de vos informations, dans vos outils. Rien n'est revendu, et vous gardez la main sur tout ce qui part à vos clients." },
    { q: "Vous venez sur place ?", a: "Oui, en Savoie et en Haute-Savoie quand c'est utile : installation, formation, dépannage. Le reste se fait à distance, ce qui permet d'avancer vite." },
  ],
  ctaTitle: "Par où commencer ?",
  ctaDiag: "Faire le diagnostic gratuit",
  ctaOffers: "Voir les offres et les prix",
};

const en: typeof fr = {
  metaTitle: "AI automation and websites in Savoie, French Alps",
  metaDescription:
    "AI automation of repetitive tasks and website design for businesses in Savoie and Haute-Savoie, French Alps: Chambéry, Annecy, Albertville, Aix-les-Bains, Thonon, Chamonix. Free quote.",
  label: "Savoie & Haute-Savoie",
  title: ["AI automation", "in Savoie."],
  intro:
    "Alpentic automates repetitive tasks for businesses across Savoie and Haute-Savoie, and builds their websites in 7 days. A studio based in Savoie: we talk by video call, and I come on site when it helps.",
  whatLabel: "What I automate",
  whatTitle: ["The tasks that come back", "every week."],
  what: [
    ["Answering customers", "Questions about opening hours, prices, directions or availability: an assistant answers from your own information, in English and French, and hands over to you when it doesn't know."],
    ["Quotes", "A request comes in through your website, an email or a message: the quote is prepared from your price list, you just approve it."],
    ["Follow-ups", "Unanswered quotes, unpaid invoices, appointments to confirm: reminders go out at the right time, without you thinking about it."],
    ["Invoices", "A finished job becomes an invoice that is sent and tracked, with no retyping in your software."],
    ["Reviews and bookings", "Bookings land straight in your schedule, and every Google review gets a draft reply to approve."],
  ],
  howLabel: "How it works",
  how: "AI does the sorting, reading and writing; automations connect your tools together. I start from the software you already use (calendar, quoting tool, inbox, booking system) rather than selling you a new one.",
  whoLabel: "Who it's for",
  who: ["Hotels, guesthouses and concierge services", "Restaurants and bars", "Building trades", "Shops", "Estate agencies", "Independent professionals and practices"],
  whereLabel: "Where I work",
  whereTitle: ["All of Savoie,", "and beyond."],
  where:
    "Across Savoie and Haute-Savoie, from Chambéry to Annecy, from Albertville to Thonon. Most of the work happens remotely: a first call, a quote, then follow-up by video call or message. To set things up or train your team, I travel across both departments. I also work with businesses all over France and abroad.",
  citiesLabel: "Towns served",
  siteLabel: "Your website",
  siteTitle: "Need a website first?",
  siteText: "Your website is live in 7 days: you pay a deposit, test the website on its preview, and pay the balance once you love it.",
  siteCta: "Order my website",
  faqLabel: "Frequently asked questions",
  faq: [
    { q: "Do I need to change my software?", a: "No. I start from what you already use and connect your tools together. I only suggest a new tool if it really saves you time." },
    { q: "How much does an automation cost?", a: "An automation starts at €490 per workflow, an assistant on your website at €790. The first call is free, and you get a costed quote before any commitment." },
    { q: "Are there monthly costs?", a: "Only the tools' running costs: AI and services like Make or Zapier are paid by usage, directly on your own account, at the provider's price. Usually €10 to €50 a month, estimated in the quote. Every automation has a 30-day guarantee; after that, maintenance (from €49 a month) is optional." },
    { q: "What about my data?", a: "Automations work from your information, inside your tools. Nothing is resold, and you stay in control of everything sent to your customers." },
    { q: "Do you come on site?", a: "Yes, across Savoie and Haute-Savoie when it helps: setup, training, troubleshooting. The rest happens remotely, which keeps things moving fast." },
  ],
  ctaTitle: "Where to start?",
  ctaDiag: "Take the free diagnostic",
  ctaOffers: "See offers and prices",
};

const PATH = "/automatisation-ia-savoie";

export async function generateMetadata({ params }: PageProps<"/[lang]/automatisation-ia-savoie">): Promise<Metadata> {
  const { lang } = await params;
  const l: Locale = isLocale(lang) ? lang : "fr";
  const t = l === "en" ? en : fr;
  return { title: t.metaTitle, description: t.metaDescription, alternates: alternates(PATH, l) };
}

export default async function SavoiePage({ params }: PageProps<"/[lang]/automatisation-ia-savoie">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = lang === "en" ? en : fr;

  // Le service décrit sur cette page, rattaché à la fiche entreprise du site
  const service = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: t.metaTitle,
    description: t.metaDescription,
    url: absolute(lang, PATH),
    provider: { "@id": "https://alpentic.com/#alpentic" },
    serviceType: lang === "en" ? "AI automation" : "Automatisation IA",
    areaServed: [{ "@type": "AdministrativeArea", name: "Savoie" }, { "@type": "AdministrativeArea", name: "Haute-Savoie" }, ...SAVOIE_CITIES.map((name) => ({ "@type": "City", name }))],
  };

  return (
    <main className="overflow-x-clip">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(service)} />
      <PageHero num="01" label={t.label} title={[t.title[0], <em key="e">{t.title[1]}</em>]} intro={t.intro} />

      {/* Ce qu'on automatise */}
      <section className="px-[var(--gutter)] pb-[var(--section)]">
        <SectionHead num="A" label={t.whatLabel} />
        <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-12">
          <div className="col-span-12 lg:col-span-5">
            <h2 className="t-h2">
              <Lines lines={[t.whatTitle[0], <em key="e">{t.whatTitle[1]}</em>]} />
            </h2>
            <p data-fade className="mt-8 max-w-md text-muted">
              {t.how}
            </p>
            <AutomationFlow locale={lang} />
          </div>
          <ul className="col-span-12 lg:col-span-6 lg:col-start-7">
            {t.what.map(([title, text], i) => {
              const Icon = ICONS[i]!;
              return (
                <li key={title} data-fade className="grid grid-cols-[2.75rem_1fr] gap-x-4 border-t border-rule py-6">
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-ink">
                    <Icon size={20} weight="light" aria-hidden />
                  </span>
                  <div>
                    <h3 className="t-h3">{title}</h3>
                    <p className="mt-2 text-muted">{text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Pour qui, et où */}
      <section className="bg-paper-2 px-[var(--gutter)] py-[var(--section)]">
        <div className="grid grid-cols-12 gap-x-[var(--gutter)] gap-y-14">
          <div className="col-span-12 lg:col-span-5">
            <SectionHead num="B" label={t.whoLabel} />
            <ul className="mt-8 flex flex-wrap gap-2">
              {t.who.map((w) => (
                <li key={w} className="rounded-full border border-rule bg-chalk px-4 py-2 text-[0.95rem]">
                  {w}
                </li>
              ))}
            </ul>
          </div>
          <div className="col-span-12 lg:col-span-6 lg:col-start-7">
            <SectionHead num="C" label={t.whereLabel} />
            <h2 className="t-h2 mt-8">
              <Lines lines={[t.whereTitle[0], <em key="e">{t.whereTitle[1]}</em>]} />
            </h2>
            <p data-fade className="mt-8 max-w-lg">
              {t.where}
            </p>
            <p className="t-label mt-10 flex items-center gap-2 text-muted">
              <MapPin size={16} weight="light" aria-hidden />
              {t.citiesLabel}
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-[0.95rem] text-muted">
              {SAVOIE_CITIES.map((c, i) => (
                <li key={c}>
                  {c}
                  {i < SAVOIE_CITIES.length - 1 && <span aria-hidden> ·</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Le site, porte d'entrée */}
      <section className="px-[var(--gutter)] py-[var(--section)]">
        <SectionHead num="D" label={t.siteLabel} />
        <div className="mt-10 grid grid-cols-12 items-end gap-x-[var(--gutter)] gap-y-8">
          <h2 className="t-h2 col-span-12 md:col-span-7">
            <Lines lines={[t.siteTitle]} />
          </h2>
          <div className="col-span-12 md:col-span-4 md:col-start-9">
            <p data-fade className="text-muted">
              {t.siteText}
            </p>
            <Link href={lp(lang, "/commander")} className="btn-amber mt-6">
              {t.siteCta}
            </Link>
          </div>
        </div>
      </section>

      {/* Questions fréquentes */}
      <section className="px-[var(--gutter)] pb-[var(--section)]">
        <SectionHead num="E" label={t.faqLabel} />
        <div className="mt-10 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-10">
          <div className="col-span-12 lg:col-span-7 lg:col-start-6">
            <Accordion items={t.faq} />
          </div>
          <div className="col-span-12 lg:col-span-4 lg:row-start-1">
            <h2 className="t-h3">{t.ctaTitle}</h2>
            <p className="mt-6 flex flex-col items-start gap-4">
              <ArrowLink href={lp(lang, "/diagnostic")}>{t.ctaDiag}</ArrowLink>
              <ArrowLink href={lp(lang, "/web-ia")}>{t.ctaOffers}</ArrowLink>
            </p>
          </div>
        </div>
      </section>

      <SiteFooter locale={lang} />
      <Effects />
    </main>
  );
}
