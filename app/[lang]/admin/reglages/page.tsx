import { getSettings } from "@/shop/application/admin";
import { Check, Field } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { settingsAction } from "../actions";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function AdminSettings() {
  const s = await getSettings(await pageDeps(), await requirePageAdmin());
  return (
    <>
      <h1 className="t-h2">Réglages</h1>
      <p className="mt-3 max-w-2xl text-muted">S&apos;appliquent aux nouvelles commandes. Une commande garde l&apos;acompte et la TVA du jour où elle a été passée.</p>
      <ActionForm action={settingsAction} submit="Enregistrer" className="mt-10 max-w-xl space-y-5">
        <Field label="Acompte par défaut (%)" name="depositPct" type="number" min={1} max={100} defaultValue={s.depositPct} required hint="20 ou 30 % en général. Une offre peut avoir le sien." />
        <Field
          label="TVA (%)"
          name="vatRate"
          inputMode="decimal"
          defaultValue={s.vatRate}
          required
          hint="0 tant que tu es en franchise de TVA : les pages affichent « TVA non applicable, art. 293 B du CGI »."
        />
        <Field label="Domaine des aperçus" name="previewDomain" defaultValue={s.previewDomain} required hint="Les sites en fabrication sont servis sous <client>.<ce domaine>. Il faut une entrée DNS joker *.ce-domaine vers le VPS." />
        <Check name="ordersOpen" defaultChecked={s.ordersOpen}>
          Commandes ouvertes
        </Check>
      </ActionForm>
    </>
  );
}
