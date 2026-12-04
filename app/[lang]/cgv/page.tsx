import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EMAIL } from "@/lib/content";
import { alternates, isLocale } from "@/lib/i18n";

// Conditions générales de vente de la création de sites. Version de base : à faire relire avant l'ouverture des paiements.

const fr = {
  title: "Conditions générales de vente",
  updated: "Version du 4 décembre 2026",
  sections: [
    ["Objet", "Ces conditions s'appliquent aux commandes de création de sites internet passées sur alpentic.com, par des professionnels comme par des particuliers. Commander implique de les accepter."],
    ["Commande et prix", "Les offres, leurs options et leurs prix sont affichés sur la page « Commander ». Une option payante cochée s'ajoute au prix du site, et l'acompte est calculé sur le total. Les prix sont exprimés en euros ; tant qu'Alpentic bénéficie de la franchise en base, la TVA n'est pas applicable (art. 293 B du CGI). Pour une offre sur devis, le prix est fixé par Alpentic puis communiqué au client avant tout paiement. Le prix d'une commande est celui affiché au moment où elle est passée."],
    ["Paiement en deux temps", "Un acompte, dont le pourcentage est indiqué avant le paiement, est réglé à la commande : il déclenche la fabrication du site. Le solde est exigible à la livraison, c'est-à-dire quand le site fonctionne sur son adresse d'aperçu. Le site n'est publié sur son nom de domaine définitif qu'une fois le solde réglé. Les paiements se font en ligne par Stripe ; une facture est émise pour chacun."],
    ["Livraison et validation", "À la livraison, le client reçoit l'adresse de l'aperçu pour tester le site. Il peut demander des retouches correspondant à la commande avant de régler le solde. Le règlement du solde vaut validation du site."],
    ["Propriété", "Les contenus fournis par le client restent sa propriété. Les droits d'exploitation sur le site réalisé sont cédés au client une fois la commande entièrement réglée."],
    ["Hébergement", "Après la mise en ligne, le site est hébergé par Alpentic dans le cadre d'un abonnement annuel de 100 € minimum, comprenant le nom de domaine, le certificat de sécurité, les sauvegardes et les mises à jour. Le client peut lui préférer la formule Suivi (49 € par mois, sans engagement), qui ajoute jusqu'à une heure de modifications par mois, non reportable d'un mois sur l'autre. Les autres modifications sont faites sur devis. Sans renouvellement, le site peut être suspendu puis supprimé, après relances par e-mail."],
    ["Droit de rétractation (particuliers)", "Un client particulier dispose de 14 jours à compter de la commande pour se rétracter, sans justification, en écrivant à " + EMAIL + ". S'il demande expressément que les travaux commencent avant la fin de ce délai, il reste redevable du montant correspondant au travail déjà réalisé ; une fois le site entièrement livré à sa demande, il perd ce droit. Sans cette demande, les travaux commencent à l'issue du délai."],
    ["Annulation", "Le client peut annuler sa commande tant qu'il n'a rien payé, depuis son espace. Après le paiement de l'acompte, l'annulation se fait par écrit ; l'acompte reste acquis à hauteur du travail réalisé."],
    ["Données personnelles", "Les données du compte servent uniquement à gérer les commandes, les paiements et la relation client. Elles ne sont ni vendues ni cédées. Le client peut demander leur consultation, rectification ou suppression à " + EMAIL + "."],
    ["Litiges", "Ces conditions sont soumises au droit français. En cas de désaccord, une solution amiable est recherchée en priorité. Un client particulier peut recourir gratuitement à un médiateur de la consommation."],
  ],
};

const en: typeof fr = {
  title: "Terms of sale",
  updated: "Version of 4 December 2026",
  sections: [
    ["Scope", "These terms apply to website orders placed on alpentic.com, by businesses and private individuals alike. Placing an order means accepting them."],
    ["Orders and prices", "Offers, their options and prices are shown on the “Order” page, in euros. A paid option that is ticked is added to the website price, and the deposit is calculated on the total. While Alpentic benefits from the French VAT exemption scheme, VAT is not applicable (art. 293 B of the French tax code). For an offer on quote, Alpentic sets the price and shares it before any payment. An order's price is the one shown when it is placed."],
    ["Two-step payment", "A deposit, whose percentage is shown before payment, is paid when ordering: it starts the work. The balance is due on delivery, i.e. when the website runs on its preview address. The website only goes live on its final domain once the balance is paid. Payments are made online with Stripe; an invoice is issued for each."],
    ["Delivery and approval", "On delivery, the customer receives the preview address to test the website and may ask for changes within the scope of the order before paying the balance. Paying the balance means approving the website."],
    ["Ownership", "Content supplied by the customer remains theirs. Usage rights to the website are transferred to the customer once the order is fully paid."],
    ["Hosting", "Once live, the website is hosted by Alpentic under a yearly subscription of at least €100, including the domain name, security certificate, backups and updates. The client may instead choose the Care plan (€49 a month, no commitment), which adds up to one hour of changes a month; unused time doesn't carry over. Other changes are quoted first. Without renewal, the website may be suspended and then deleted, after email reminders."],
    ["Right of withdrawal (private individuals)", "A private customer has 14 days from the order to withdraw, without giving a reason, by writing to " + EMAIL + ". If they expressly ask for work to start before this period ends, they owe the amount corresponding to the work already done; once the website is fully delivered at their request, this right is lost. Without such a request, work starts after the period."],
    ["Cancellation", "The customer may cancel from their account as long as nothing has been paid. After the deposit, cancellation is made in writing; the deposit is kept in proportion to the work done."],
    ["Personal data", "Account data is only used to manage orders, payments and the customer relationship. It is never sold or transferred. Customers may ask to access, correct or delete it at " + EMAIL + "."],
    ["Disputes", "These terms are governed by French law. Any disagreement is first settled amicably. A private customer may use a consumer mediator free of charge."],
  ],
};

export async function generateMetadata({ params }: PageProps<"/[lang]/cgv">): Promise<Metadata> {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  return { title: (l === "en" ? en : fr).title, alternates: alternates("/cgv", l) };
}

export default async function Terms({ params }: PageProps<"/[lang]/cgv">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = lang === "en" ? en : fr;
  return (
    <main className="px-[var(--gutter)] pb-[var(--section)] pt-32 sm:pt-40">
      <article className="mx-auto max-w-3xl">
        <h1 className="t-h2">{t.title}</h1>
        <p className="t-label mt-4 text-muted">{t.updated}</p>
        <div className="mt-12 space-y-8">
          {t.sections.map(([h, p], i) => (
            <section key={h} className="grid gap-2 border-t border-rule pt-4 sm:grid-cols-[3rem_1fr]">
              <span className="t-label text-muted tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h2 className="t-h3">{h}</h2>
                <p className="mt-3">{p}</p>
              </div>
            </section>
          ))}
        </div>
      </article>
    </main>
  );
}
