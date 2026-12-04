import { notFound } from "next/navigation";
import Link from "next/link";
import { quotableOffers, quoterOf, sellerQuotes } from "@/shop/application/sales";
import { amounts } from "@/shop/domain/order";
import { formatEur } from "@/shop/domain/money";
import { AccountHeader, Notice } from "@/components/shop/account-header";
import { Field, Select, TextArea } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { StatusPill } from "@/components/shop/order-bits";
import { createSellerQuoteAction } from "../actions";
import { pageDeps, requirePageUser } from "@/lib/shop-session";

// Dépend de la session : rendu à la requête
export const instant = false;

// Devis faits par un commercial (droit « devis » donné dans le tableau de bord de prospection).
// Page en français seulement, comme l'admin.
export default async function SellerQuotes({ params, searchParams }: PageProps<"/[lang]/compte/devis">) {
  const { lang } = await params;
  if (lang !== "fr") notFound();
  const user = await requirePageUser("fr", "/compte/devis");
  const d = await pageDeps();
  const quoter = await quoterOf(d, user);
  if (!quoter) {
    return (
      <>
        <AccountHeader l="fr" user={user} title="Devis" />
        <Notice tone="warn">
          Cette page est réservée aux commerciaux d&apos;Alpentic qui ont le droit de faire des devis, avec un compte vérifié à la même adresse que
          leur fiche commerciale. Demande à Jérémy.
        </Notice>
      </>
    );
  }
  const [offers, mine] = await Promise.all([quotableOffers(d, user), sellerQuotes(d, user)]);
  const q = await searchParams;
  const pick = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  const created = pick("cree");
  const prospect = pick("prospect");
  const kind = { web: "Site", automation: "Automatisation" } as const;

  return (
    <>
      <AccountHeader l="fr" user={user} title="Devis" current="quotes" quoter />
      {created && (
        <div className="mb-8">
          <Notice tone="ok">Devis {created} créé : le client a reçu un e-mail et le retrouve dans son espace. Jérémy est prévenu.</Notice>
        </div>
      )}
      <p className="max-w-2xl text-muted">
        Après un appel ou un rendez-vous, prépare le devis de ton client, {quoter.name}. Il doit d&apos;abord avoir créé son compte sur le site, avec
        l&apos;adresse que tu indiques. Il accepte les CGV et paie l&apos;acompte en ligne, puis le projet suit son cours avec Jérémy.
      </p>

      <ActionForm action={createSellerQuoteAction} submit="Créer le devis et prévenir le client" tone="signal" className="mt-10 grid max-w-3xl gap-5 sm:grid-cols-2">
        <Field label="Adresse e-mail du client" name="customerEmail" type="email" defaultValue={pick("email")} autoComplete="off" required className="sm:col-span-2" />
        <Select
          label="Offre"
          name="offerId"
          options={offers.map((o) => [o.id, `${kind[o.category]} · ${o.nameFr} (dès ${formatEur(o.priceCents, "fr")})`])}
          required
          className="sm:col-span-2"
        />
        <Field label="Nom du projet" name="projectName" defaultValue={pick("projet")} placeholder="Site du Chalet des Cimes" required className="sm:col-span-2" />
        <TextArea
          label="Ce qui est compris"
          name="brief"
          hint="Visible par le client : le périmètre exact du devis."
          placeholder={"Cinq pages en français et en anglais\nFormulaire de réservation\nFiche Google à jour"}
          className="sm:col-span-2"
        />
        <Field label="Prix (€)" name="price" inputMode="decimal" required hint="Pas moins que le prix de départ de l'offre. L'acompte est celui d'Alpentic." />
        {prospect && /^\d+$/.test(prospect) && <input type="hidden" name="prospectId" value={prospect} />}
      </ActionForm>

      <section className="mt-16">
        <h2 className="t-label text-muted">Mes devis</h2>
        {mine.length === 0 ? (
          <p className="mt-4 text-muted">Aucun devis pour l&apos;instant.</p>
        ) : (
          <ul className="mt-3 border-t border-rule">
            {mine.map((o) => {
              const a = amounts(o);
              return (
                <li key={o.id} className="grid grid-cols-12 items-center gap-x-4 gap-y-2 border-b border-rule py-5">
                  <span className="col-span-12 sm:col-span-5">
                    <span className="t-h3 block">{o.projectName}</span>
                    <span className="t-label mt-1 block text-muted">
                      {o.number} · {o.customer.name}
                      {o.customer.company ? ` · ${o.customer.company}` : ""}
                    </span>
                  </span>
                  <span className="col-span-7 sm:col-span-4">
                    <StatusPill status={o.status} l="fr" />
                  </span>
                  <span className="col-span-5 text-right tabular-nums sm:col-span-3">{a ? formatEur(a.total, "fr") : "—"}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-6 text-[0.95rem] text-muted">
          Un souci sur un devis (remise, acompte, annulation) ? Jérémy s&apos;en occupe. <Link href="/compte" className="underline">Retour à mon espace</Link>
        </p>
      </section>
    </>
  );
}
