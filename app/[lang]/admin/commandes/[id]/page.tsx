import Link from "next/link";
import { notFound } from "next/navigation";
import { orderDetail } from "@/shop/application/admin";
import { isShopError } from "@/shop/domain/errors";
import { formatEur } from "@/shop/domain/money";
import { amounts, workCanStartOn } from "@/shop/domain/order";
import { Field, TextArea } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { StatusPill, Steps } from "@/components/shop/order-bits";
import { adminMessageAction, cancelAction, deliverAction, milestoneReadyAction, noteAction, reopenAction, setPriceAction } from "../../actions";
import { milestoneAmounts, nextToDeliver } from "@/shop/domain/milestone";
import { MessageThread } from "@/components/shop/message-thread";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";
import { paymentStatusLabel, shopText } from "@/lib/shop-i18n";

const ACTIONS: Record<string, string> = {
  "order.placed": "Commande passée",
  "order.priced": "Prix fixé",
  "order.quoted": "Devis préparé",
  "milestone.ready": "Étape livrée, à valider",
  "order.terms_accepted": "CGV acceptées par le client",
  "order.delivered": "Livré",
  "order.reopened": "Repassé en production",
  "order.cancelled": "Annulé (admin)",
  "order.cancelled_by_client": "Annulé par le client",
  "payment.started": "Page de paiement ouverte",
  "payment.paid": "Paiement reçu",
  "payment.failed": "Paiement échoué",
  "payment.expired": "Page de paiement expirée",
  "payment.amount_mismatch": "⚠ Montant inattendu",
  "payment.unexpected_state": "⚠ Paiement sur une commande close",
  "message.client": "Message du client",
  "message.admin": "Message envoyé au client",
};

// Page propre à chaque commande, toujours rendue à la requête (session + identifiant)
export const instant = false;

export default async function AdminOrder({ params }: PageProps<"/[lang]/admin/commandes/[id]">) {
  const { id } = await params;
  const data = await orderDetail(await pageDeps(), await requirePageAdmin(), id).catch((e) => {
    if (isShopError(e) && e.code === "not_found") notFound();
    throw e;
  });
  const { order: o, payments, audit, messages, milestones } = data;
  const a = amounts(o);
  const stageAmounts = a ? milestoneAmounts(a.total, a.deposit, milestones) : [];
  const next = o.status === "in_progress" ? nextToDeliver(milestones) : null;
  const STAGE = { pending: "À venir", ready: "Livrée, en attente du paiement", paid: "Payée" } as const;
  const date = (d: Date) => d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
  const startOn = workCanStartOn(o, o.customer.kind);

  return (
    <>
      <p className="t-label text-muted">
        <Link href="/admin" className="link-u">
          Commandes
        </Link>{" "}
        / {o.number}
      </p>
      <h1 className="t-h2 mt-4">{o.projectName}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <StatusPill status={o.status} l="fr" />
        {o.launch && <span className="t-label rounded-full bg-signal px-3 py-1 text-ink">Offre de lancement</span>}
        <span className="t-label text-muted">
          {o.offerNameFr} · passée le {date(o.createdAt)}
        </span>
      </div>
      {/* Projet par étapes : l'avancement se lit dans l'échéancier */}
      {milestones.length === 0 && (
        <div className="mt-8 max-w-2xl">
          <Steps status={o.status} labels={shopText("fr").order.steps} />
        </div>
      )}

      <div className="mt-12 grid gap-x-[var(--gutter)] gap-y-12 lg:grid-cols-12">
        <div className="space-y-10 lg:col-span-7">
          {(o.status === "quote_requested" || o.status === "pending_deposit") && (
            <section className="rounded-[6px] bg-chalk p-6">
              <h2 className="t-h3">{o.status === "quote_requested" ? "Chiffrer le devis" : "Corriger le prix"}</h2>
              <p className="mt-2 text-[0.95rem] text-muted">Prix hors taxes. Le client reçoit un e-mail et peut payer l&apos;acompte.</p>
              <ActionForm action={setPriceAction.bind(null, o.id)} submit="Enregistrer le prix" className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field label="Prix HT (€)" name="price" inputMode="decimal" defaultValue={o.priceCents ? String(o.priceCents / 100) : ""} required />
                <Field label="Acompte (%)" name="depositPct" type="number" min={1} max={100} defaultValue={o.depositPct} required />
              </ActionForm>
            </section>
          )}

          {milestones.length > 0 && (
            <section className="rounded-[6px] bg-chalk p-6">
              <h2 className="t-h3">Échéancier</h2>
              <p className="mt-2 text-[0.95rem] text-muted">
                Acompte de {o.depositPct} % à la signature, puis une étape à la fois : tu la marques livrée, le client la vérifie et la règle pour la valider.
              </p>
              <ol className="mt-5 space-y-3 text-[0.95rem]">
                {milestones.map((m, i) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
                    <span>
                      <span className="t-label text-muted">Étape {m.position} · {m.pct} %</span>
                      <span className="block">{m.label}</span>
                      <span className="block text-muted">
                        {formatEur(stageAmounts[i] ?? 0, "fr")} · {STAGE[m.status]}
                      </span>
                    </span>
                    {next?.id === m.id && (
                      <ActionForm
                        action={milestoneReadyAction.bind(null, o.id, m.id)}
                        submit="Marquer livrée, à valider"
                        tone="signal"
                        confirm={`Marquer « ${m.label} » comme livrée ? Le client reçoit un e-mail pour la vérifier et la régler.`}
                        className="[&>div]:mt-0"
                      />
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {o.status === "in_progress" && milestones.length === 0 && (
            <section className="rounded-[6px] bg-chalk p-6">
              <h2 className="t-h3">Livrer</h2>
              <p className="mt-2 text-[0.95rem] text-muted">
                Le site doit tourner sur son aperçu : c&apos;est la preuve de fonctionnement envoyée au client, qui peut alors payer le solde.
              </p>
              <ActionForm action={deliverAction.bind(null, o.id)} submit="Marquer comme livré" tone="signal" className="mt-5">
                <Field label="Adresse de l'aperçu" name="previewUrl" type="url" defaultValue={`https://${o.previewHost}`} required />
              </ActionForm>
            </section>
          )}

          {o.status === "delivered" && (
            <section className="rounded-[6px] bg-chalk p-6">
              <h2 className="t-h3">En attente du solde</h2>
              <p className="mt-2 text-[0.95rem]">
                Aperçu envoyé :{" "}
                <a href={o.previewUrl ?? "#"} target="_blank" rel="noopener" className="link-u break-all">
                  {o.previewUrl}
                </a>
              </p>
              <ActionForm action={reopenAction.bind(null, o.id)} submit="Retouches demandées : repasser en production" tone="ghost" className="mt-3" />
            </section>
          )}

          {/* Échanges avec le client : il reçoit chaque message par e-mail et peut répondre */}
          <section>
            <h2 className="t-label text-muted">Échanges avec le client</h2>
            <div className="mt-3">
              <MessageThread messages={messages} self="admin" locale="fr" labels={{ client: o.customer.name, admin: "Vous", empty: "Pas encore de message." }} />
            </div>
            <ActionForm action={adminMessageAction.bind(null, o.id)} submit="Envoyer au client" className="mt-4" resetOnSuccess>
              <TextArea label="" name="body" placeholder="Une question sur le projet, une info à demander…" maxLength={4000} required className="[&_textarea]:min-h-24" />
            </ActionForm>
          </section>

          <section>
            <h2 className="t-label text-muted">Note interne</h2>
            <ActionForm action={noteAction.bind(null, o.id)} submit="Enregistrer la note" tone="ghost" className="mt-2">
              <TextArea label="" name="note" defaultValue={o.adminNote} />
            </ActionForm>
          </section>

          <section>
            <h2 className="t-label text-muted">Journal</h2>
            <ol className="mt-3 space-y-2 border-l border-rule pl-4 text-[0.95rem]">
              {audit.map((e, i) => (
                <li key={i}>
                  <span className="tabular-nums text-muted">{date(e.at)}</span> · {ACTIONS[e.action] ?? e.action}
                  {e.data && Object.keys(e.data).length > 0 && <span className="t-log block text-muted">{JSON.stringify(e.data)}</span>}
                </li>
              ))}
            </ol>
          </section>

          {o.status !== "completed" && o.status !== "cancelled" && (
            <section className="border-t border-rule pt-6">
              <h2 className="t-label text-muted">Annuler la commande</h2>
              <ActionForm action={cancelAction.bind(null, o.id)} submit="Annuler la commande" tone="ghost" confirm="Annuler définitivement cette commande ? Le client sera prévenu." className="mt-2">
                <Field label="Motif (interne)" name="reason" />
              </ActionForm>
            </section>
          )}
        </div>

        <aside className="space-y-6 text-[0.97rem] lg:col-span-5">
          <dl className="space-y-4 border-t border-rule pt-4">
            <div>
              <dt className="t-label text-muted">Client</dt>
              <dd className="mt-1">
                {o.customer.name}
                {o.customer.company && ` · ${o.customer.company}`}
                <br />
                <a href={`mailto:${o.customer.email}?subject=${encodeURIComponent(`${o.number} · ${o.projectName}`)}`} className="link-u">
                  {o.customer.email}
                </a>
                {o.customer.phone && (
                  <>
                    <br />
                    <a href={`tel:${o.customer.phone.replace(/\s/g, "")}`} className="link-u">
                      {o.customer.phone}
                    </a>
                  </>
                )}
                <span className="block text-[0.85rem] text-muted">
                  {o.customer.kind === "pro" ? "Professionnel" : "Particulier"} · e-mails en {o.customer.locale === "en" ? "anglais" : "français"}
                </span>
              </dd>
            </div>
            {o.customer.kind === "particulier" && (
              <div>
                <dt className="t-label text-muted">Rétractation</dt>
                <dd className="mt-1">{o.withdrawalWaiverAt ? "Renonciation expresse : travaux immédiats" : `Pas de renonciation : travaux à partir du ${startOn.toLocaleDateString("fr-FR")}`}</dd>
              </div>
            )}
            {milestones.length === 0 && (
              <div>
                <dt className="t-label text-muted">Domaine</dt>
                <dd className="mt-1">
                  {o.domain ?? "—"} <span className="text-muted">({{ own: "le sien", buy: "à acheter", later: "plus tard" }[o.domainMode]})</span>
                </dd>
              </div>
            )}
            {o.options.length > 0 && (
              <div>
                <dt className="t-label text-muted">Options choisies</dt>
                <dd className="mt-1 font-medium">{o.options.map((x) => `${x.fr}${x.priceCents ? ` (+${formatEur(x.priceCents)})` : ""}`).join(", ")}</dd>
              </div>
            )}
            {milestones.length === 0 && (
              <div>
                <dt className="t-label text-muted">Aperçu réservé</dt>
                <dd className="mt-1 break-all">{o.previewHost}</dd>
              </div>
            )}
            <div>
              <dt className="t-label text-muted">Montants</dt>
              <dd className="mt-1 tabular-nums">
                {a ? (
                  <>
                    {formatEur(o.priceCents!)} HT · TVA {o.vatRate} % · <strong className="font-medium">{formatEur(a.total)} TTC</strong>
                    <br />
                    Acompte {o.depositPct} % : {formatEur(a.deposit)} · {milestones.length ? `Étapes : ${formatEur(a.balance)}` : `Solde : ${formatEur(a.balance)}`}
                    {o.hostingYearlyCents > 0 && (
                      <>
                        <br />
                        Hébergement : {formatEur(o.hostingYearlyCents)}/an
                      </>
                    )}
                  </>
                ) : (
                  "À chiffrer"
                )}
              </dd>
            </div>
          </dl>
          <div className="border-t border-rule pt-4">
            <h2 className="t-label text-muted">Paiements</h2>
            {payments.length === 0 ? (
              <p className="mt-1 text-muted">Aucun.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 tabular-nums">
                {payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-4">
                    <span>
                      {p.kind === "deposit" ? "Acompte" : p.kind === "milestone" ? `Étape ${milestones.find((m) => m.id === p.milestoneId)?.position ?? ""}` : "Solde"} · {paymentStatusLabel.fr[p.status]}
                      {p.paidAt && <span className="text-muted"> · {p.paidAt.toLocaleDateString("fr-FR")}</span>}
                    </span>
                    <span>{formatEur(p.amountCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {o.brief && (
            <div className="border-t border-rule pt-4">
              <h2 className="t-label text-muted">Description du client</h2>
              <p className="mt-2 whitespace-pre-line">{o.brief}</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
