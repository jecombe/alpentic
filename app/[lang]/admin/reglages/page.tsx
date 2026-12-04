import { getSettings } from "@/shop/application/admin";
import { Check, Field, Select } from "@/components/shop/fields";

const DAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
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
        <fieldset className="space-y-4 rounded-[6px] border border-rule p-4">
          <legend className="t-label px-1">Offre de lancement</legend>
          <Field label="Dernier jour de l'offre" name="launchEndsOn" type="date" defaultValue={s.launchEndsOn ?? ""} hint="Vide : pas de date de fin." />
          <Field label="Nombre de places" name="launchSlots" type="number" min={0} defaultValue={s.launchSlots ?? ""} hint="Commandes au prix de lancement (les annulées libèrent leur place). Vide : sans limite. 0 : offre arrêtée." />
          <p className="text-[0.9rem] text-muted">Les prix de lancement se règlent offre par offre, dans « Offres et prix ».</p>
        </fieldset>
        <fieldset className="space-y-4 rounded-[6px] border border-rule p-4">
          <legend className="t-label px-1">Disponibilités pour les rendez-vous</legend>
          <p className="text-[0.9rem] text-muted">Plages horaires de chaque jour, séparées par des virgules (heure de Paris). Vide : pas de rendez-vous ce jour-là.</p>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <Field key={d} label={DAYS[d]!} name={`day${d}`} defaultValue={(s.agenda.weekly[String(d)] ?? []).join(", ")} placeholder="Fermé (ex. 09:00-12:00, 14:00-18:00)" />
          ))}
          <Field label="Jours fermés" name="closedDays" defaultValue={s.agenda.closedDays.join(" ")} placeholder="2026-12-25 2027-01-01" hint="Dates AAAA-MM-JJ séparées par des espaces : fériés, vacances." />
          <div className="grid gap-4 sm:grid-cols-3">
            <Select label="Durée" name="slotMinutes" defaultValue={String(s.agenda.slotMinutes)} options={[["15", "15 min"], ["20", "20 min"], ["30", "30 min"], ["45", "45 min"], ["60", "1 h"], ["90", "1 h 30"]]} />
            <Field label="Délai minimum (h)" name="minNoticeHours" type="number" min={0} defaultValue={s.agenda.minNoticeHours} />
            <Field label="Réservable sur (jours)" name="horizonDays" type="number" min={1} max={90} defaultValue={s.agenda.horizonDays} />
          </div>
        </fieldset>
        <Check name="ordersOpen" defaultChecked={s.ordersOpen}>
          Commandes ouvertes
        </Check>
      </ActionForm>
    </>
  );
}
