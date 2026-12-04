import { listOffers } from "@/shop/application/admin";
import { formatEur } from "@/shop/domain/money";
import type { Offer } from "@/shop/domain/offer";
import { Check, Field, Select, TextArea } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { createOfferAction, updateOfferAction } from "../actions";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function AdminOffers() {
  const offers = await listOffers(await pageDeps(), await requirePageAdmin());
  return (
    <>
      <h1 className="t-h2">Offres et prix</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Prix hors taxes. Un changement s&apos;applique aux nouvelles commandes : celles déjà passées gardent leur prix. Acompte vide = réglage général.
      </p>
      <div className="mt-10 space-y-4">
        {offers.map((o) => (
          <details key={o.id} className="group rounded-[6px] bg-chalk open:pb-2">
            <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-3 p-5">
              <span className="t-h3">
                <span className="t-label mr-2 rounded-full bg-paper-2 px-2 py-0.5 align-middle text-muted">{o.category === "automation" ? "Automatisation" : "Site"}</span>
                {o.nameFr} {!o.active && <span className="t-label ml-2 rounded-full bg-paper-2 px-2 py-0.5 align-middle text-muted">masquée</span>}
              </span>
              <span className="tabular-nums text-muted">
                {o.quoteOnly && "dès "}
                {formatEur(o.priceCents)}{o.launchPriceCents ? ` (lancement : ${formatEur(o.launchPriceCents)})` : ""} · {o.depositPct ? `acompte ${o.depositPct} %` : "acompte par défaut"} · hébergement {o.hostingYearlyCents ? `${formatEur(o.hostingYearlyCents)}/an` : "aucun"}
              </span>
            </summary>
            <div className="px-5 pb-4">
              <ActionForm action={updateOfferAction.bind(null, o.id)} submit="Enregistrer">
                <OfferFields o={o} />
              </ActionForm>
            </div>
          </details>
        ))}
      </div>

      <section className="mt-14 border-t border-rule pt-6">
        <h2 className="t-h3">Nouvelle offre</h2>
        <ActionForm action={createOfferAction} submit="Créer l'offre" className="mt-6">
          <OfferFields />
        </ActionForm>
      </section>
    </>
  );
}

function OfferFields({ o }: { o?: Offer }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select label="Type d'offre" name="category" defaultValue={o?.category ?? "web"} options={[["web", "Site web : commandé et payé en ligne"], ["automation", "Automatisation : commence par un rendez-vous"]]} className="sm:col-span-2" />
      <Field label="Nom (FR)" name="nameFr" defaultValue={o?.nameFr} required />
      <Field label="Nom (EN)" name="nameEn" defaultValue={o?.nameEn} />
      <Field label="Identifiant dans l'adresse" name="slug" defaultValue={o?.slug} placeholder="site-vitrine" required />
      <Field label="Ordre d'affichage" name="position" type="number" defaultValue={o?.position ?? 10} />
      <Field label="Prix (€, hors TVA si elle s'applique)" name="price" inputMode="decimal" defaultValue={o ? String(o.priceCents / 100) : ""} required />
      <Field label="Acompte (%) — vide = réglage général" name="depositPct" type="number" min={1} max={100} defaultValue={o?.depositPct ?? ""} />
      <Field label="Prix de lancement (€) — vide = aucun" name="launchPrice" inputMode="decimal" defaultValue={o?.launchPriceCents ? String(o.launchPriceCents / 100) : ""} hint="Appliqué pendant l'offre de lancement (dates et places dans Réglages)." />
      <Field label="Bonus de lancement (FR)" name="launchPerkFr" defaultValue={o?.launchPerkFr} placeholder="Ex. fiche Google Business incluse" />
      <Field label="Bonus de lancement (EN)" name="launchPerkEn" defaultValue={o?.launchPerkEn} />
      <Field label="Hébergement (€/an) — 0 = aucun, sinon 100 minimum" name="hosting" inputMode="decimal" defaultValue={o ? String(o.hostingYearlyCents / 100) : "100"} />
      <div className="flex flex-col justify-end gap-2 pb-1">
        <Check name="quoteOnly" defaultChecked={o?.quoteOnly}>
          Sur devis (prix « à partir de »)
        </Check>
        <Check name="active" defaultChecked={o?.active ?? true}>
          En vente
        </Check>
      </div>
      <TextArea label="Accroche (FR)" name="pitchFr" defaultValue={o?.pitchFr} className="[&_textarea]:min-h-20" />
      <TextArea label="Accroche (EN)" name="pitchEn" defaultValue={o?.pitchEn} className="[&_textarea]:min-h-20" />
      <TextArea label="Inclus (FR), une ligne par élément" name="includesFr" defaultValue={o?.includesFr.join("\n")} />
      <TextArea label="Inclus (EN), une ligne par élément" name="includesEn" defaultValue={o?.includesEn.join("\n")} />
      <TextArea label="Options à cocher (FR), une par ligne" name="optionsFr" defaultValue={o?.optionsFr.join("\n")} hint="Ex. Automatisation IA. Le client les coche en commandant." className="[&_textarea]:min-h-20" />
      <TextArea label="Options à cocher (EN), dans le même ordre" name="optionsEn" defaultValue={o?.optionsEn.join("\n")} className="[&_textarea]:min-h-20" />
      <TextArea
        label="Prix des options (€), dans le même ordre"
        name="optionsPrice"
        defaultValue={o?.optionsPriceCents.map((c) => String(c / 100)).join("\n")}
        hint="Une ligne par option. Vide ou 0 = comprise ou chiffrée dans le devis. Ajouté au prix du site quand le client la coche."
        className="[&_textarea]:min-h-20"
      />
    </div>
  );
}
