import { getSettings, listCustomers, listOffers } from "@/shop/application/admin";
import { formatEur } from "@/shop/domain/money";
import { Field, Select, TextArea } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { createQuoteAction } from "../actions";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";

// Dépend de la session : rendu à la requête
export const instant = false;

// Devis préparé après un échange : il apparaît dans l'espace du client, qui accepte les CGV et paie l'acompte
export default async function AdminNewQuote({ searchParams }: PageProps<"/[lang]/admin/devis">) {
  const d = await pageDeps();
  const me = await requirePageAdmin();
  const [customers, offers, settings] = await Promise.all([listCustomers(d, me), listOffers(d, me), getSettings(d, me)]);
  const q = await searchParams;
  const pick = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  const clients = customers.filter((u) => u.role !== "admin");
  const kind = { web: "Site", automation: "Automatisation" } as const;

  return (
    <>
      <h1 className="t-h2">Nouveau devis</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Après un appel découverte ou un rendez-vous : choisis le client et l&apos;offre, fixe le prix. Le devis apparaît dans son espace et il reçoit un
        e-mail. Il accepte les CGV et paie l&apos;acompte en ligne, puis la commande suit son cours comme les autres.
      </p>

      {clients.length === 0 ? (
        <p className="mt-10 text-muted">Aucun client pour l&apos;instant : il doit d&apos;abord créer son compte (à la prise de rendez-vous, par exemple).</p>
      ) : (
        <ActionForm action={createQuoteAction} submit="Créer le devis et prévenir le client" tone="signal" className="mt-10 grid max-w-3xl gap-5 sm:grid-cols-2">
          <Select
            label="Client"
            name="customerId"
            defaultValue={pick("client")}
            options={clients.map((u) => [u.id, `${u.name}${u.company ? ` · ${u.company}` : ""} · ${u.email}`])}
            required
          />
          <Select
            label="Offre"
            name="offerId"
            defaultValue={pick("offre")}
            options={offers.map((o) => [o.id, `${kind[o.category]} · ${o.nameFr} (dès ${formatEur(o.priceCents, "fr")})${o.active ? "" : " · inactive"}`])}
            required
          />
          <Field label="Nom du projet" name="projectName" placeholder="Formulaire de commande vacanciers" required className="sm:col-span-2" />
          <TextArea
            label="Ce qui est compris"
            name="brief"
            hint="Visible par le client : le périmètre exact du devis."
            placeholder={"Formulaire de commande en français et en anglais\nConfirmation automatique au client\nRécapitulatif par e-mail à chaque commande"}
            className="sm:col-span-2"
          />
          <Field label="Prix total (€)" name="price" inputMode="decimal" required />
          <Field label="Acompte à la signature (%)" name="depositPct" type="number" min={1} max={100} defaultValue={settings.depositPct} required />
          <TextArea
            label="Échéancier (facultatif)"
            name="milestones"
            hint="Pour un projet livré par lots : une étape par ligne, « pourcentage | ce qui est livré ». Acompte + étapes = 100 %. Chaque étape se paie quand tu la marques livrée et que le client la valide. Vide : acompte puis solde à la livraison."
            placeholder={"30 | Lot 1 : demande sur le site → devis automatique\n30 | Lot 2 : relances et factures automatiques\n10 | Recette : 2 semaines en réel, documentation remise"}
            className="sm:col-span-2 [&_textarea]:min-h-28"
          />
        </ActionForm>
      )}
    </>
  );
}
