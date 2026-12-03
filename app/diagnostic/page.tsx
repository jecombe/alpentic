import type { Metadata } from "next";
import DiagnosticSection from "@/components/diagnostic-section";
import Effects from "@/components/effects";
import SiteFooter from "@/components/site-footer";
import { PageHero } from "@/components/ui";

export const metadata: Metadata = {
  title: "Diagnostic IA gratuit",
  description:
    "Répondez à cinq questions sur votre activité : l'assistant Alpentic vous propose une solution web ou IA sur mesure, avec un devis gratuit sous 24h.",
};

export default function Diagnostic() {
  return (
    <main className="overflow-x-clip">
      <PageHero
        num="02"
        label="Diagnostic IA"
        title={["Votre solution", <em key="e">sur mesure.</em>]}
        intro="Cinq questions sur votre activité, une proposition concrète en quelques secondes, puis un devis gratuit si vous voulez aller plus loin."
      />
      <div className="pb-[var(--section)]">
        <DiagnosticSection num="01" id="chat" />
      </div>
      <SiteFooter />
      <Effects />
    </main>
  );
}
