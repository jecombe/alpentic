import Link from "next/link";
import { notFound } from "next/navigation";
import { myOrder } from "@/shop/application/orders";
import { isShopError } from "@/shop/domain/errors";
import { formatEur } from "@/shop/domain/money";
import { amountDue, amounts, clientCanCancel, needsConsent, workCanStartOn } from "@/shop/domain/order";
import { milestoneAmounts } from "@/shop/domain/milestone";
import { Check } from "@/components/shop/fields";
import { AccountHeader, Notice } from "@/components/shop/account-header";
import { ActionForm } from "@/components/shop/form";
import { StatusPill, Steps } from "@/components/shop/order-bits";
import { cancelOrderAction, orderMessageAction, payAction } from "../../actions";
import { TextArea } from "@/components/shop/fields";
import { MessageThread } from "@/components/shop/message-thread";
import { EMAIL } from "@/lib/content";
import { pageDeps, requirePageUser } from "@/lib/shop-session";
import { paymentStatusLabel, shopText } from "@/lib/shop-i18n";
import { isLocale, lp } from "@/lib/i18n";

// Page propre à chaque commande, toujours rendue à la requête (session + identifiant)
export const instant = false;

export default async function OrderPage({ params, searchParams }: PageProps<"/[lang]/compte/commandes/[id]">) {
  const { lang, id } = await params;
  const l = isLocale(lang) ? lang : "fr";
  const user = await requirePageUser(l, lp(l, `/compte/commandes/${id}`));
  const t = shopText(l);
  const o = t.order;

  const data = await myOrder(await pageDeps(), user, id).catch((e) => {
    if (isShopError(e)) notFound();
    throw e;
  });
  const { order, payments, messages, milestones, category } = data;
  const isSite = category === "web";
  const p = t.place;
  const consent = needsConsent(order);
  const a = amounts(order);
  const due = amountDue(order, milestones);
  const stage = milestones.find((m) => m.id === due?.milestoneId);
  const stageAmounts = a ? milestoneAmounts(a.total, a.deposit, milestones) : [];
  const paiement = (await searchParams).paiement;
  const date = (d: Date) => d.toLocaleDateString(l === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const startOn = workCanStartOn(order, user.kind);
  const money = (c: number) => `${formatEur(c, l)}${order.vatRate > 0 ? ` ${o.ttc}` : ""}`;
  const domainLabel = { own: o.domainOwn, buy: o.domainBuy, later: o.domainLater }[order.domainMode];

  return (
    <>
      <AccountHeader l={l} user={user} title={order.projectName} current="orders" />

      <div className="flex flex-wrap items-center gap-3">
        <StatusPill status={order.status} l={l} />
        <span className="t-label text-muted">
          {order.number} · {l === "en" ? order.offerNameEn : order.offerNameFr} · {date(order.createdAt)}
        </span>
      </div>
      {/* Projet par étapes : l'avancement se lit dans l'échéancier, pas dans la frise d'un site */}
      {milestones.length === 0 && (
        <div className="mt-8">
          <Steps status={order.status} labels={o.steps} />
        </div>
      )}

      <div className="mt-8 space-y-3">
        {paiement === "ok" && <Notice tone="ok">{o.paidOk}</Notice>}
        {paiement === "annule" && <Notice>{o.paidCancel}</Notice>}
      </div>

      <div className="mt-10 grid gap-x-[var(--gutter)] gap-y-10 md:grid-cols-12">
        {/* Étape en cours et action attendue du client */}
        <section className="md:col-span-7">
          <div className="rounded-[6px] bg-chalk p-6 sm:p-8">
            {order.status === "quote_requested" && <p>{o.quoteWait}</p>}
            {order.status === "in_progress" && !due && <p>{isSite && milestones.length === 0 ? o.inProgress : o.inProgressProject}</p>}
            {order.status === "completed" && <p>{o.completed}</p>}
            {order.status === "cancelled" && <p className="text-muted">{o.cancelled}</p>}
            {order.status === "delivered" && order.previewUrl && (
              <div className="mb-6">
                <p>{o.previewReady}</p>
                <a href={order.previewUrl} target="_blank" rel="noopener" className="link-u mt-2 inline-block break-all text-lg">
                  {order.previewUrl} ↗
                </a>
              </div>
            )}
            {due && consent && <p className="mb-6">{o.quoteReady}</p>}
            {due && (
              <div>
                <p className="t-label text-muted">
                  {due.kind === "deposit" ? `${o.deposit} (${order.depositPct} %)` : due.kind === "milestone" ? `${o.stage} ${stage?.position} · ${stage?.label}` : o.balance}
                </p>
                <p className="t-h3 mt-1 tabular-nums">{money(due.cents)}</p>
                {due.kind === "milestone" && <p className="mt-2 text-[0.95rem] text-muted">{o.stageReady}</p>}
                <ActionForm action={payAction.bind(null, l, order.id)} submit={due.kind === "deposit" ? o.payDeposit : due.kind === "milestone" ? o.payStage : o.payBalance} tone="signal">
                  {consent && (
                    <div className="mb-5 mt-4 space-y-3">
                      {user.kind === "particulier" && (
                        <Check name="waiveWithdrawal">
                          {p.waiver} <span className="block text-[0.85rem] text-muted">{p.waiverHint}</span>
                        </Check>
                      )}
                      <Check name="acceptTerms" required>
                        {p.terms}{" "}
                        <Link href={lp(l, "/cgv")} target="_blank" className="link-u">
                          {p.termsLink}
                        </Link>
                      </Check>
                    </div>
                  )}
                </ActionForm>
              </div>
            )}
          </div>

          {isSite && (order.status === "pending_deposit" || order.status === "in_progress") && (
            <p className="mt-5 text-[0.95rem] text-muted">
              {o.previewSoon} <span className="break-all text-ink">https://{order.previewHost}</span>
            </p>
          )}
          {user.kind === "particulier" && !consent && !order.withdrawalWaiverAt && startOn > order.createdAt && order.status !== "cancelled" && (
            <p className="mt-3 text-[0.95rem] text-muted">
              {o.withdrawal} {date(startOn)}.
            </p>
          )}
          {clientCanCancel(order) && (
            <div className="mt-8">
              <ActionForm action={cancelOrderAction.bind(null, l, order.id)} submit={o.cancel} confirm={o.cancelConfirm} tone="ghost" />
            </div>
          )}
        </section>

        <aside className="space-y-8 md:col-span-5">
          <dl className="space-y-4 border-t border-rule pt-4 text-[0.97rem]">
            {isSite && (
              <div>
                <dt className="t-label text-muted">{o.domain}</dt>
                <dd className="mt-1">{order.domain ? `${order.domain} (${domainLabel})` : domainLabel}</dd>
              </div>
            )}
            {order.options.length > 0 && (
              <div>
                <dt className="t-label text-muted">{o.options}</dt>
                <dd className="mt-1">{order.options.map((x) => `${l === "en" ? x.en : x.fr}${x.priceCents ? ` (+${formatEur(x.priceCents, l)})` : ""}`).join(", ")}</dd>
              </div>
            )}
            {a && (
              <div>
                <dt className="t-label text-muted">{o.amounts}</dt>
                <dd className="mt-1 space-y-1 tabular-nums">
                  <p className="flex justify-between gap-4">
                    <span>{o.total}</span> <span>{money(a.total)}</span>
                  </p>
                  <p className="flex justify-between gap-4 text-muted">
                    <span>
                      {o.deposit} ({order.depositPct} %)
                    </span>
                    <span>{formatEur(a.deposit, l)}</span>
                  </p>
                  <p className="flex justify-between gap-4 text-muted">
                    <span>{milestones.length ? o.stagesTotal : o.balance}</span> <span>{formatEur(a.balance, l)}</span>
                  </p>
                  {order.vatRate === 0 && <p className="pt-1 text-[0.85rem] text-muted">{o.vatNone}</p>}
                  {order.launch && <p className="t-label pt-1 text-ink">★ {o.launch}</p>}
                </dd>
              </div>
            )}
            {order.hostingYearlyCents > 0 && (
              <div>
                <dt className="t-label text-muted">{o.hosting}</dt>
                <dd className="mt-1 tabular-nums">
                  {formatEur(order.hostingYearlyCents, l)}
                  {o.perYear}
                </dd>
              </div>
            )}
          </dl>

          {milestones.length > 0 && a && (
            <div className="border-t border-rule pt-4">
              <h2 className="t-label text-muted">{o.schedule}</h2>
              <ol className="mt-2 space-y-2 text-[0.95rem]">
                <li className="flex justify-between gap-4 tabular-nums">
                  <span>
                    {o.scheduleDeposit} ({order.depositPct} %)
                  </span>
                  <span>{formatEur(a.deposit, l)}</span>
                </li>
                {milestones.map((m, i) => (
                  <li key={m.id} className="flex justify-between gap-4">
                    <span>
                      {o.stage} {m.position} · {m.label}
                      <span className={`block text-[0.85rem] ${m.status === "ready" ? "text-ink" : "text-muted"}`}>{o.stageStatus[m.status]}</span>
                    </span>
                    <span className="tabular-nums">{formatEur(stageAmounts[i] ?? 0, l)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {payments.length > 0 && (
            <div className="border-t border-rule pt-4">
              <h2 className="t-label text-muted">{o.payments}</h2>
              <ul className="mt-2 space-y-1.5 text-[0.95rem] tabular-nums">
                {payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-4">
                    <span>
                      {p.kind === "deposit" ? o.deposit : p.kind === "milestone" ? `${o.stage} ${milestones.find((m) => m.id === p.milestoneId)?.position ?? ""}` : o.balance} · {paymentStatusLabel[l][p.status]}
                    </span>
                    <span>{formatEur(p.amountCents, l)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {order.brief && (
            <div className="border-t border-rule pt-4">
              <h2 className="t-label text-muted">{o.project}</h2>
              <p className="mt-2 whitespace-pre-line text-[0.95rem]">{order.brief}</p>
            </div>
          )}
        </aside>
      </div>

      {/* Échanges : le client complète son projet, Jérémy pose ses questions */}
      <section id="echanges" className="mt-16 grid gap-x-[var(--gutter)] gap-y-8 border-t border-rule pt-8 md:grid-cols-12">
        <div className="md:col-span-5">
          <h2 className="t-h3">{o.talkTitle}</h2>
          <p className="mt-4 text-[0.97rem] text-muted">{o.talkIntro}</p>
          <p className="mt-4 text-[0.95rem]">
            {o.talkDirect}{" "}
            <a href={`mailto:${EMAIL}?subject=${encodeURIComponent(`${order.number} · ${order.projectName}`)}`} className="link-u">
              {EMAIL}
            </a>
          </p>
        </div>
        <div className="md:col-span-7">
          <MessageThread messages={messages} self="client" locale={l} labels={{ client: o.talkYou, admin: o.talkMe, empty: o.talkEmpty }} />
          <ActionForm action={orderMessageAction.bind(null, l, order.id)} submit={o.talkSend} className="mt-6" resetOnSuccess>
            <TextArea label="" name="body" placeholder={o.talkPlaceholder} maxLength={4000} required className="[&_textarea]:min-h-24" />
          </ActionForm>
        </div>
      </section>

      <p className="mt-14">
        <Link href={lp(l, "/compte")} className="link-u">
          ← {o.back}
        </Link>
      </p>
    </>
  );
}
