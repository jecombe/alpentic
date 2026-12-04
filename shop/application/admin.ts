import { ShopError } from "../domain/errors.ts";
import { split } from "../domain/money.ts";
import { validateOffer, type Offer, type OfferInput } from "../domain/offer.ts";
import { amounts, assertTransition, orderNumber, previewHostFor, validatePreviewUrl, validateQuote, type Order, type OrderStatus, type QuoteInput } from "../domain/order.ts";
import { validateSettings, type Settings } from "../domain/settings.ts";
import type { User } from "../domain/user.ts";
import type { Deps } from "../ports/index.ts";
import { requireAdmin } from "./auth.ts";
import { cancelledMail, deliveredMail, milestoneReadyMail, quoteReadyMail } from "./notifications.ts";
import { milestoneAmounts, nextToDeliver } from "../domain/milestone.ts";

const link = (d: Deps, l: "fr" | "en", id: string) => `${d.config.baseUrl}${l === "en" ? "/en" : ""}/compte/commandes/${id}`;

export async function listOrders(d: Deps, me: User | null, filter?: { status?: OrderStatus }) {
  requireAdmin(me);
  return d.repos.orders.listAll(filter);
}

export async function orderDetail(d: Deps, me: User | null, id: string) {
  requireAdmin(me);
  const order = await d.repos.orders.withCustomer(id);
  if (!order) throw new ShopError("not_found");
  const [payments, audit, messages, milestones] = await Promise.all([
    d.repos.payments.listByOrder(id),
    d.repos.audit.forOrder(id),
    d.repos.messages.forOrder(id),
    d.repos.milestones.forOrder(id),
  ]);
  return { order, payments, audit, messages, milestones };
}

async function load(d: Deps, id: string) {
  const order = await d.repos.orders.withCustomer(id);
  if (!order) throw new ShopError("not_found");
  return order;
}

// Fixe (ou corrige) le prix tant que rien n'est payé. Une demande de devis passe alors en attente d'acompte.
export async function setPrice(d: Deps, me: User | null, id: string, priceCents: number, depositPct: number): Promise<Order> {
  const admin = requireAdmin(me);
  if (!Number.isInteger(priceCents) || priceCents <= 0) throw new ShopError("invalid_price", "priceCents");
  if (!Number.isInteger(depositPct) || depositPct < 1 || depositPct > 100) throw new ShopError("invalid_deposit", "depositPct");
  const order = await load(d, id);
  if (order.status !== "quote_requested" && order.status !== "pending_deposit") throw new ShopError("invalid_transition");
  const status = "pending_deposit" as const;
  if (order.status !== status) assertTransition(order.status, status);
  const updated = await d.repos.orders.update(id, { priceCents, depositPct, status }, order.status);
  if (!updated) throw new ShopError("invalid_transition");
  await d.repos.audit.record({ actorId: admin.id, orderId: id, action: "order.priced", data: { priceCents, depositPct } });
  const s = split(priceCents, updated.vatRate, depositPct);
  const c = order.customer;
  await d.mailer.send(quoteReadyMail(c.email, c.name, updated, s.total, s.deposit, link(d, c.locale, id), c.locale));
  return updated;
}

// Devis préparé après un échange avec le client (appel découverte, rendez-vous) : n'importe quelle
// offre, automatisations comprises, au prix fixé par Jérémy. Il apparaît dans l'espace du client,
// qui accepte les CGV et paie l'acompte en ligne.
export async function createQuote(d: Deps, me: User | null, input: QuoteInput): Promise<Order> {
  const admin = requireAdmin(me);
  const q = validateQuote(input);
  const customer = await d.repos.users.byId(q.customerId);
  if (!customer) throw new ShopError("not_found");
  const offer = await d.repos.offers.byId(q.offerId);
  if (!offer) throw new ShopError("offer_unavailable");
  return placeQuote(d, admin.id, customer, offer, q);
}

// Crée la commande « en attente d'acompte » et prévient le client. Commun aux devis de Jérémy
// et à ceux des commerciaux (shop/application/sales.ts).
export async function placeQuote(
  d: Deps,
  actorId: string,
  customer: User,
  offer: Offer,
  q: ReturnType<typeof validateQuote>,
  auditData: Record<string, unknown> = {},
): Promise<Order> {
  const order = await d.tx(async (repos) => {
    const settings = await repos.settings.get();
    const now = d.clock.now();
    const seq = await repos.orders.nextSequence();
    const o = await repos.orders.create({
      number: orderNumber(now.getFullYear(), seq),
      userId: customer.id,
      offerId: offer.id,
      offerNameFr: offer.nameFr,
      offerNameEn: offer.nameEn,
      status: "pending_deposit",
      projectName: q.projectName,
      brief: q.brief,
      domainMode: "later",
      domain: null,
      options: [],
      priceCents: q.priceCents,
      launch: false,
      depositPct: q.depositPct,
      vatRate: settings.vatRate,
      hostingYearlyCents: offer.category === "web" ? offer.hostingYearlyCents : 0,
      previewHost: previewHostFor(q.projectName, seq, settings.previewDomain),
      termsAcceptedAt: null,
      withdrawalWaiverAt: null,
    });
    if (q.milestones.length) await repos.milestones.createMany(o.id, q.milestones);
    await repos.audit.record({
      actorId,
      orderId: o.id,
      action: "order.quoted",
      data: { offer: offer.slug, priceCents: q.priceCents, depositPct: q.depositPct, ...(q.milestones.length ? { milestones: q.milestones.length } : {}), ...auditData },
    });
    return o;
  });
  const s = split(q.priceCents, order.vatRate, q.depositPct);
  await d.mailer.send(quoteReadyMail(customer.email, customer.name, order, s.total, s.deposit, link(d, customer.locale, order.id), customer.locale));
  return order;
}

// Livraison : le site tourne sur l'aperçu, le client peut le tester et régler le solde
export async function markDelivered(d: Deps, me: User | null, id: string, previewUrl: string): Promise<Order> {
  const admin = requireAdmin(me);
  const url = validatePreviewUrl(previewUrl);
  const order = await load(d, id);
  // Un projet avec échéancier se livre étape par étape (markMilestoneReady), pas d'un bloc
  if ((await d.repos.milestones.forOrder(id)).length) throw new ShopError("invalid_transition");
  assertTransition(order.status, "delivered");
  const updated = await d.repos.orders.update(id, { status: "delivered", previewUrl: url, deliveredAt: d.clock.now() }, order.status);
  if (!updated) throw new ShopError("invalid_transition");
  await d.repos.audit.record({ actorId: admin.id, orderId: id, action: "order.delivered", data: { previewUrl: url } });
  const a = amounts(updated);
  const c = order.customer;
  await d.mailer.send(deliveredMail(c.email, c.name, updated, a?.balance ?? 0, link(d, c.locale, id), c.locale));
  return updated;
}

// Une étape de l'échéancier est livrée : le client est prévenu, il la vérifie puis la règle pour la valider.
// Les étapes se suivent : seule la prochaine non payée peut être livrée, une fois l'acompte reçu.
export async function markMilestoneReady(d: Deps, me: User | null, orderId: string, milestoneId: string) {
  const admin = requireAdmin(me);
  const order = await load(d, orderId);
  if (order.status !== "in_progress") throw new ShopError("invalid_transition");
  const list = await d.repos.milestones.forOrder(orderId);
  const next = nextToDeliver(list);
  if (!next || next.id !== milestoneId) throw new ShopError("invalid_transition");
  const updated = await d.repos.milestones.update(next.id, { status: "ready", readyAt: d.clock.now() }, "pending");
  if (!updated) throw new ShopError("invalid_transition");
  await d.repos.audit.record({ actorId: admin.id, orderId, action: "milestone.ready", data: { label: next.label } });
  const a = amounts(order)!;
  const amount = milestoneAmounts(a.total, a.deposit, list)[list.findIndex((m) => m.id === next.id)]!;
  const c = order.customer;
  await d.mailer.send(milestoneReadyMail(c.email, c.name, order, next.label, amount, link(d, c.locale, orderId), c.locale));
  return updated;
}

// Le client demande des retouches : retour en production
export async function reopen(d: Deps, me: User | null, id: string): Promise<Order> {
  const admin = requireAdmin(me);
  const order = await load(d, id);
  if (order.status !== "delivered") throw new ShopError("invalid_transition");
  const updated = await d.repos.orders.update(id, { status: "in_progress" }, "delivered");
  if (!updated) throw new ShopError("invalid_transition");
  await d.repos.audit.record({ actorId: admin.id, orderId: id, action: "order.reopened" });
  return updated;
}

// Annulation par Jérémy. Les remboursements éventuels se font dans Stripe.
export async function cancel(d: Deps, me: User | null, id: string, reason: string): Promise<Order> {
  const admin = requireAdmin(me);
  const order = await load(d, id);
  assertTransition(order.status, "cancelled");
  const updated = await d.repos.orders.update(id, { status: "cancelled", cancelledAt: d.clock.now() }, order.status);
  if (!updated) throw new ShopError("invalid_transition");
  const paid = (await d.repos.payments.listByOrder(id)).filter((p) => p.status === "paid");
  await d.repos.audit.record({ actorId: admin.id, orderId: id, action: "order.cancelled", data: { reason: reason.slice(0, 500), paidCents: paid.reduce((s, p) => s + p.amountCents, 0) } });
  if (paid.length) await d.repos.jobs.enqueue("instance.destroy", id, { host: order.previewHost });
  const c = order.customer;
  await d.mailer.send(cancelledMail(c.email, c.name, updated, c.locale));
  return updated;
}

export async function saveNote(d: Deps, me: User | null, id: string, note: string) {
  requireAdmin(me);
  const order = await load(d, id);
  await d.repos.orders.update(order.id, { adminNote: note.slice(0, 5000) });
}

// ── Offres ────────────────────────────────────────────────────

export async function listOffers(d: Deps, me: User | null): Promise<Offer[]> {
  requireAdmin(me);
  return d.repos.offers.list();
}

export async function createOffer(d: Deps, me: User | null, input: OfferInput): Promise<Offer> {
  const admin = requireAdmin(me);
  const offer = await d.repos.offers.create(validateOffer(input));
  if (!offer) throw new ShopError("invalid_slug", "slug");
  await d.repos.audit.record({ actorId: admin.id, orderId: null, action: "offer.created", data: { slug: offer.slug } });
  return offer;
}

// Les commandes passées gardent leur prix : il est copié dans la commande
export async function updateOffer(d: Deps, me: User | null, id: string, input: OfferInput) {
  const admin = requireAdmin(me);
  if (!(await d.repos.offers.byId(id))) throw new ShopError("not_found");
  if (!(await d.repos.offers.update(id, validateOffer(input)))) throw new ShopError("invalid_slug", "slug");
  await d.repos.audit.record({ actorId: admin.id, orderId: null, action: "offer.updated", data: { id, slug: input.slug, priceCents: input.priceCents } });
}

// ── Réglages et clients ───────────────────────────────────────

export async function getSettings(d: Deps, me: User | null): Promise<Settings> {
  requireAdmin(me);
  return d.repos.settings.get();
}

export async function updateSettings(d: Deps, me: User | null, input: Settings) {
  const admin = requireAdmin(me);
  const s = validateSettings(input);
  await d.repos.settings.save(s);
  await d.repos.audit.record({ actorId: admin.id, orderId: null, action: "settings.updated", data: s });
}

export async function listCustomers(d: Deps, me: User | null) {
  requireAdmin(me);
  return d.repos.users.list();
}
