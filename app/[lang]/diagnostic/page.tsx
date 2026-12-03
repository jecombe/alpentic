import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DiagnosticSection from "@/components/diagnostic-section";
import Effects from "@/components/effects";
import SiteFooter from "@/components/site-footer";
import { PageHero } from "@/components/ui";
import { alternates, isLocale } from "@/lib/i18n";

const fr = {
  metaTitle: "Diagnostic gratuit",
  metaDescription:
    "Répondez à cinq questions sur votre activité : l'assistant Alpentic vous propose un site ou des automatisations sur mesure, avec un devis gratuit sous 24h.",
  label: "Diagnostic",
  title: ["Votre solution", "sur mesure."],
  intro: "Cinq questions sur votre activité, une proposition concrète en quelques secondes, puis un devis gratuit si vous voulez aller plus loin.",
};

const en: typeof fr = {
  metaTitle: "Free diagnostic",
  metaDescription:
    "Answer five questions about your business: Alpentic's assistant suggests a tailored website or automation, with a free quote within 24 hours.",
  label: "Diagnostic",
  title: ["Your tailored", "solution."],
  intro: "Five questions about your business, a concrete proposal in seconds, then a free quote if you want to go further.",
};

export async function generateMetadata({ params }: PageProps<"/[lang]/diagnostic">): Promise<Metadata> {
  const { lang } = await params;
  const t = lang === "en" ? en : fr;
  return { title: t.metaTitle, description: t.metaDescription, alternates: alternates("/diagnostic", isLocale(lang) ? lang : "fr") };
}

export default async function Diagnostic({ params }: PageProps<"/[lang]/diagnostic">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = lang === "en" ? en : fr;
  return (
    <main className="overflow-x-clip">
      <PageHero num="02" label={t.label} title={[t.title[0], <em key="e">{t.title[1]}</em>]} intro={t.intro} />
      <div className="pb-[var(--section)]">
        <DiagnosticSection num="01" id="chat" locale={lang} />
      </div>
      <SiteFooter locale={lang} />
      <Effects />
    </main>
  );
}
