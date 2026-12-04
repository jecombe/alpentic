import { ShopError } from "../domain/errors.ts";
import { split } from "../domain/money.ts";
import { launchState, priceNow, type LaunchState } from "../domain/launch.ts";
import { optionsTotal, type Offer } from "../domain/offer.ts";
import {
  amountDue,
  amounts,
  assertTransition,
  clientCanCancel,
  needsConsent,
  orderNumber,
  previewHostFor,
  validateOrderRequest,
  type Order,
  type OrderRequest,
  type PaymentConsent,
} from "../domain/order.ts";
import type { OrderMessage } from "../domain/message.ts";
import type { Payment } from "../domain/payment.ts";
import type { Milestone } from "../domain/milestone.ts";
import type { User } from "../domain/user.ts";
import type { Deps } from "../ports/index.ts";
import { adminMail, cancelledMail } from "./notifications.ts";

const accountUrl = (d: Deps, l: "fr" | "en", orderId?: string) =>
  `${d.config.baseUrl}${l === "en" ? "/en" : ""}/compte${orderId ? `/commandes/${orderId}` : ""}`;
export const adminOrderUrl = (d: Deps, orderId: string) => `${d.config.baseUrl}/admin/commandes/${orderId}`;

// Places de l'offre de lancement déjà prises : commandes de sites ET rendez-vous d'automatisation
export async function launchUsed(repos: Deps["repos"]): Promise<number> {
  const [orders, bookings] = await Promise.all([repos.orders.countLaunch(), repos.bookings.countLaunch()]);
  return orders + bookings;
}

// Prix affichés : celui qui s'applique maintenant (lancement ou normal), et le prix normal TTC pour mémoire
export type CatalogEntry = Offer & { depositPct: number; totalCents: number; depositCents: number; launch: boolean; normalTotalCents: number };

// Offres en vente, avec le total TTC et l'acompte calculés selon les réglages du moment
export async function catalog(
  d: Deps,
  category: Offer["category"] = "web",
): Promise<{ offers: CatalogEntry[]; ordersOpen: boolean; vatRate: number; depositPct: number; launch: LaunchState }> {
  const [offers, settings, used] = await Promise.all([d.repos.offers.list({ activeOnly: true, category }), d.repos.settings.get(), launchUsed(d.repos)]);
  const launch = launchState(settings, d.clock.now(), used);
  return {
    ordersOpen: settings.ordersOpen,
    vatRate: settings.vatRate,
    depositPct: settings.depositPct,
    launch,
    offers: offers.map((o) => {
      const pct = o.depositPct ?? settings.depositPct;
      const price = priceNow(o, launch);
      const s = split(price.cents, settings.vatRate, pct);
      return { ...o, depositPct: pct, totalCents: s.total, depositCents: s.deposit, launch: price.launch, normalTotalCents: split(o.priceCents, settings.vatRate, pct).total };
    }),
  };
}

export async function placeOrder(d: Deps, user: User, offerSlug: string, req: OrderRequest): Promise<Order> {
  const r = validateOrderRequest(req);
  const order = await d.tx(async (repos) => {
    const settings = await repos.settings.get();
    if (!settings.ordersOpen) throw new ShopError("orders_closed");
    const offer = await repos.offers.bySlug(offerSlug);
    // Les automatisations ne se commandent pas en ligne : elles commencent par un rendez-vous
    if (!offer || !offer.active || offer.category !== "web") throw new ShopError("offer_unavailable");
    const now = d.clock.now();
    // Le prix de lancement s'applique tant qu'il reste des places et que l'offre n'est pas finie
    const price = priceNow(offer, launchState(settings, now, await launchUsed(repos)));
    const picked = r.options.filter((i) => i < offer.optionsFr.length);
    const seq = await repos.orders.nextSequence();
    const o = await repos.orders.create({
      number: orderNumber(now.getFullYear(), seq),
      userId: user.id,
      offerId: offer.id,
      offerNameFr: offer.nameFr,
      offerNameEn: offer.nameEn,
      // Sur devis : Jérémy fixe le prix avant que l'acompte soit demandé
      status: offer.quoteOnly ? "quote_requested" : "pending_deposit",
      projectName: r.projectName,
      brief: r.brief,
      domainMode: r.domainMode,
      domain: r.domain,
      // Seules les options réellement proposées par l'offre sont retenues, avec leur prix du moment
      options: picked.map((i) => ({ fr: offer.optionsFr[i]!, en: offer.optionsEn[i] ?? offer.optionsFr[i]!, priceCents: offer.optionsPriceCents[i] ?? 0 })),
      // Prix fixe : l'offre + les options payantes cochées, l'acompte se calcule sur le tout
      priceCents: offer.quoteOnly ? null : price.cents + optionsTotal(offer, picked),
      launch: price.launch,
      depositPct: offer.depositPct ?? settings.depositPct,
      vatRate: settings.vatRate,
      hostingYearlyCents: offer.hostingYearlyCents,
      previewHost: previewHostFor(r.projectName, seq, settings.previewDomain),
      termsAcceptedAt: now,
      withdrawalWaiverAt: user.kind === "particulier" && r.waiveWithdrawal ? now : null,
    });
    await repos.audit.record({ actorId: user.id, orderId: o.id, action: "order.placed", data: { offer: offer.slug, ...(price.launch ? { launch: true } : {}) } });
    return o;
  });
  await d.mailer.send(
    adminMail(
      d.config.notifyEmail,
      `${order.status === "quote_requested" ? "Demande de devis" : "Nouvelle commande"} ${order.number}`,
      [
        `${user.name}${user.company ? ` (${user.company})` : ""} <${user.email}>`,
        `${order.offerNameFr} · ${order.projectName}${order.launch ? " · offre de lancement" : ""}`,
        ...(order.options.length ? [`Options : ${order.options.map((o) => o.fr).join(", ")}`] : []),
        "",
        order.brief || "(pas de description)",
      ],
      adminOrderUrl(d, order.id),
    ),
  );
  return order;
}

async function ownOrder(d: Deps, user: User, orderId: string): Promise<Order> {
  const o = await d.repos.orders.byId(orderId);
  // Même réponse pour « n'existe pas » et « pas à vous »
  if (!o || o.userId !== user.id) throw new ShopError("not_found");
  return o;
}

export async function myOrders(d: Deps, user: User): Promise<Order[]> {
  return d.repos.orders.listByUser(user.id);
}

export async function myOrder(
  d: Deps,
  user: User,
  orderId: string,
): Promise<{ order: Order; payments: Payment[]; messages: OrderMessage[]; milestones: Milestone[]; category: Offer["category"] }> {
  const order = await ownOrder(d, user, orderId);
  const [payments, messages, offer, milestones] = await Promise.all([
    d.repos.payments.listByOrder(order.id),
    d.repos.messages.forOrder(order.id),
    d.repos.offers.byId(order.offerId),
    d.repos.milestones.forOrder(order.id),
  ]);
  // Une automatisation n'a ni domaine ni aperçu de site : la page client les masque
  return { order, payments, messages, milestones, category: offer?.category ?? "web" };
}

// Ouvre (ou rouvre) la page de paiement de l'étape en cours : acompte ou solde
export async function startPayment(d: Deps, user: User, orderId: string, consent?: PaymentConsent): Promise<string> {
  let order = await ownOrder(d, user, orderId);
  const milestones = await d.repos.milestones.forOrder(order.id);
  const due = amountDue(order, milestones);
  if (!due) throw new ShopError("nothing_to_pay");

  // Devis préparé par Jérémy : les CGV s'acceptent ici, avant le premier paiement
  if (needsConsent(order)) {
    if (!consent?.acceptTerms) throw new ShopError("terms_required", "acceptTerms");
    const now = d.clock.now();
    const updated = await d.repos.orders.update(order.id, { termsAcceptedAt: now, withdrawalWaiverAt: user.kind === "particulier" && consent.waiveWithdrawal ? now : null }, order.status);
    if (!updated) throw new ShopError("invalid_transition");
    order = updated;
    await d.repos.audit.record({ actorId: user.id, orderId: order.id, action: "order.terms_accepted", data: { waiveWithdrawal: !!updated.withdrawalWaiverAt } });
  }

  const open = await d.repos.payments.openFor(order.id, due.kind, due.milestoneId);
  if (open?.providerSessionId && open.amountCents === due.cents) {
    const url = await d.payments.openCheckoutUrl(open.providerSessionId);
    if (url) return url;
    await d.repos.payments.update(open.id, { status: "expired" });
  }

  // Relu en base : l'objet `user` de la requête peut dater d'avant un premier paiement
  let customerId = (await d.repos.users.byId(user.id))?.stripeCustomerId ?? null;
  if (!customerId) {
    customerId = await d.payments.ensureCustomer(user);
    await d.repos.users.setStripeCustomerId(user.id, customerId);
  }

  const l = user.locale;
  const back = accountUrl(d, l, order.id);
  const stage = milestones.find((m) => m.id === due.milestoneId);
  const step = (fr: boolean) =>
    stage ? (fr ? `Étape ${stage.position} : ${stage.label}` : `Stage ${stage.position}: ${stage.label}`) : due.kind === "deposit" ? (fr ? `Acompte (${order.depositPct} %)` : `Deposit (${order.depositPct}%)`) : fr ? "Solde" : "Balance";
  const label = l === "en" ? `${step(false)} · ${order.offerNameEn} · ${order.projectName}` : `${step(true)} · ${order.offerNameFr} · ${order.projectName}`;
  const session = await d.payments.createCheckout({
    customerId,
    orderId: order.id,
    orderNumber: order.number,
    kind: due.kind,
    amountCents: due.cents,
    description: label,
    locale: l,
    successUrl: `${back}?paiement=ok`,
    cancelUrl: `${back}?paiement=annule`,
  });
  await d.repos.payments.create({ orderId: order.id, kind: due.kind, amountCents: due.cents, providerSessionId: session.sessionId, milestoneId: due.milestoneId ?? null });
  await d.repos.audit.record({ actorId: user.id, orderId: order.id, action: "payment.started", data: { kind: due.kind, cents: due.cents } });
  return session.url;
}

export async function cancelByClient(d: Deps, user: User, orderId: string): Promise<Order> {
  const order = await ownOrder(d, user, orderId);
  if (!clientCanCancel(order)) throw new ShopError("invalid_transition");
  assertTransition(order.status, "cancelled");
  const updated = await d.repos.orders.update(order.id, { status: "cancelled", cancelledAt: d.clock.now() }, order.status);
  if (!updated) throw new ShopError("invalid_transition");
  await d.repos.audit.record({ actorId: user.id, orderId: order.id, action: "order.cancelled_by_client" });
  await d.mailer.send(cancelledMail(user.email, user.name, updated, user.locale));
  await d.mailer.send(adminMail(d.config.notifyEmail, `Commande annulée par le client ${order.number}`, [`${user.name} <${user.email}>`, order.projectName], adminOrderUrl(d, order.id)));
  return updated;
}

export { amounts };
