import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_AGENDA } from "../../shop/domain/booking.ts";
import * as auth from "../../shop/application/auth.ts";
import * as orders from "../../shop/application/orders.ts";
import * as admin from "../../shop/application/admin.ts";
import { handlePaymentEvent } from "../../shop/application/payments.ts";
import { sendAdminMessage, sendClientMessage } from "../../shop/application/messages.ts";
import { bookCall, bookingOptions, cancelBookingByClient, myUpcomingBookings, setBookingStatus } from "../../shop/application/bookings.ts";
import type { OfferInput } from "../../shop/domain/offer.ts";
import type { PaymentEvent } from "../../shop/domain/payment.ts";
import { testDeps } from "../../shop/testing/memory.ts";

const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

const vitrine: OfferInput = {
  slug: "site-vitrine", category: "web", nameFr: "Site vitrine", nameEn: "Business website", pitchFr: "", pitchEn: "", includesFr: [], includesEn: [], optionsFr: [], optionsEn: [], optionsPriceCents: [], launchPriceCents: null, launchPerkFr: "", launchPerkEn: "",
  priceCents: 99000, quoteOnly: false, depositPct: null, hostingYearlyCents: 10000, active: true, position: 1,
};
const surMesure: OfferInput = { ...vitrine, slug: "sur-mesure", nameFr: "Sur mesure", nameEn: "Custom", priceCents: 250000, quoteOnly: true, position: 2, optionsFr: ["Automatisation IA"], optionsEn: ["AI automation"], optionsPriceCents: [0] };
const request = { projectName: "Chalet Les Cimes", brief: "Un site pour louer le chalet", domainMode: "own" as const, domain: "chalet-cimes.fr", acceptTerms: true, waiveWithdrawal: false };

async function setup() {
  const t = testDeps();
  await t.deps.repos.offers.create(vitrine);
  await t.deps.repos.offers.create(surMesure);
  await t.deps.repos.offers.create({ ...vitrine, slug: "ancienne", active: false });
  const client = (await auth.signup(t.deps, { email: "jo@chalet.fr", password: "motdepasse-solide", name: "Jo", kind: "pro", company: "Chalet SAS", locale: "fr" })).user;
  await auth.signup(t.deps, { email: "jeremy@alpentic.test", password: "motdepasse-admin", name: "Jérémy", kind: "pro", company: "Alpentic", locale: "fr" });
  const tok = /t=(tok\d+)/.exec(t.mailer.to("jeremy@alpentic.test")[0]!.text)![1]!;
  const me = await auth.verifyEmail(t.deps, tok);
  t.mailer.sent.length = 0;
  return { ...t, client, me };
}

const paid = (sessionId: string, amountCents: number, id = `evt_${sessionId}`): PaymentEvent => ({ id, type: "paid", sessionId, paymentId: "pi_1", invoiceId: "in_1", amountCents });

describe("catalogue", () => {
  it("ne montre que les offres actives, avec l'acompte du moment", async () => {
    const t = await setup();
    await t.deps.repos.settings.save({ ...(await t.deps.repos.settings.get()), vatRate: 20, depositPct: 20 });
    const c = await orders.catalog(t.deps);
    assert.deepEqual(c.offers.map((o) => o.slug), ["site-vitrine", "sur-mesure"]);
    assert.equal(c.offers[0]!.totalCents, 118800);
    assert.equal(c.offers[0]!.depositCents, 23760);
  });
});

describe("commande d'un site à prix fixe", () => {
  it("parcours complet : acompte → aperçu → livraison → solde → mise en ligne", async () => {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.equal(order.status, "pending_deposit");
    assert.equal(order.number, "AL-2026-0001");
    assert.equal(order.previewHost, "chalet-les-cimes-0001.apercu.alpentic.com");
    assert.equal(order.priceCents, 99000);
    assert.equal(order.depositPct, 30);
    assert.match(t.mailer.to("jeremy@alpentic.test")[0]!.subject, /Nouvelle commande AL-2026-0001/);

    // Acompte
    const url = await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(url, "https://pay.test/cs_1");
    const checkout = t.gateway.checkouts[0]!;
    assert.equal(checkout.amountCents, 29700);
    assert.equal(checkout.kind, "deposit");
    assert.equal(checkout.customerId, "cus_1");
    assert.equal(checkout.successUrl, `https://alpentic.test/compte/commandes/${order.id}?paiement=ok`);
    assert.equal((await t.deps.repos.users.byId(t.client.id))?.stripeCustomerId, "cus_1");

    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 29700)), "advanced");
    let o = (await t.deps.repos.orders.byId(order.id))!;
    assert.equal(o.status, "in_progress");
    assert.deepEqual(t.mem.state.jobs.map((j) => j.kind), ["instance.create"]);
    assert.match(t.mailer.to("jo@chalet.fr").at(-1)!.subject, /Acompte reçu/);

    // Rien à payer pendant la production
    await assert.rejects(orders.startPayment(t.deps, t.client, order.id), code("nothing_to_pay"));

    // Livraison avec la preuve de fonctionnement
    await assert.rejects(admin.markDelivered(t.deps, t.me, order.id, "pas une url"), code("preview_url_required"));
    o = await admin.markDelivered(t.deps, t.me, order.id, "https://chalet-les-cimes-0001.apercu.alpentic.com");
    assert.equal(o.status, "delivered");
    const deliveredMail = t.mailer.to("jo@chalet.fr").at(-1)!;
    assert.match(deliveredMail.text, /chalet-les-cimes-0001\.apercu\.alpentic\.com/);
    assert.match(deliveredMail.text, /693\s?€/);

    // Solde
    await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(t.gateway.checkouts[1]!.amountCents, 69300);
    assert.equal(t.gateway.checkouts[1]!.kind, "balance");
    assert.equal(t.gateway.customers, 1, "le client Stripe est réutilisé");
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_2", 69300)), "advanced");
    o = (await t.deps.repos.orders.byId(order.id))!;
    assert.equal(o.status, "completed");
    assert.ok(o.completedAt);
    assert.deepEqual(t.mem.state.jobs.map((j) => j.kind), ["instance.create", "instance.go_live"]);
    assert.deepEqual(t.mem.state.jobs[1]!.payload, { host: o.previewHost, domain: "chalet-cimes.fr" });
  });

  it("un domaine à acheter crée une tâche d'achat après l'acompte, pas avant", async () => {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "site-vitrine", { ...request, domainMode: "buy" });
    assert.equal(t.mem.state.jobs.length, 0);
    await orders.startPayment(t.deps, t.client, order.id);
    await handlePaymentEvent(t.deps, paid("cs_1", 29700));
    assert.deepEqual(t.mem.state.jobs.map((j) => j.kind), ["instance.create", "domain.purchase"]);
  });

  it("le prix de la commande ne bouge plus si l'offre change", async () => {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    const offer = (await t.deps.repos.offers.bySlug("site-vitrine"))!;
    await admin.updateOffer(t.deps, t.me, offer.id, { ...vitrine, priceCents: 150000 });
    await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(t.gateway.checkouts[0]!.amountCents, 29700);
  });

  it("réutilise la page de paiement encore ouverte au lieu d'en créer une autre", async () => {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await orders.startPayment(t.deps, t.client, order.id);
    await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(t.gateway.checkouts.length, 1);
    t.gateway.open.clear(); // la page a expiré chez Stripe
    assert.equal(await orders.startPayment(t.deps, t.client, order.id), "https://pay.test/cs_2");
    assert.equal(t.mem.state.payments[0]!.status, "expired");
  });

  it("un autre client ne voit ni ne paie la commande", async () => {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    const other = (await auth.signup(t.deps, { email: "autre@x.fr", password: "motdepasse-solide", name: "Autre", kind: "particulier", locale: "fr" })).user;
    await assert.rejects(orders.myOrder(t.deps, other, order.id), code("not_found"));
    await assert.rejects(orders.startPayment(t.deps, other, order.id), code("not_found"));
    await assert.rejects(orders.cancelByClient(t.deps, other, order.id), code("not_found"));
    assert.deepEqual(await orders.myOrders(t.deps, other), []);
  });

  it("refuse une offre désactivée, les commandes fermées et les CGV non acceptées", async () => {
    const t = await setup();
    await assert.rejects(orders.placeOrder(t.deps, t.client, "ancienne", request), code("offer_unavailable"));
    await assert.rejects(orders.placeOrder(t.deps, t.client, "inexistante", request), code("offer_unavailable"));
    await assert.rejects(orders.placeOrder(t.deps, t.client, "site-vitrine", { ...request, acceptTerms: false }), code("terms_required"));
    await t.deps.repos.settings.save({ ...(await t.deps.repos.settings.get()), ordersOpen: false, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA });
    await assert.rejects(orders.placeOrder(t.deps, t.client, "site-vitrine", request), code("orders_closed"));
    assert.equal(t.mem.state.orders.length, 0);
  });

  it("note la renonciation au délai de rétractation d'un particulier, jamais celle d'un pro", async () => {
    const t = await setup();
    const part = (await auth.signup(t.deps, { email: "part@x.fr", password: "motdepasse-solide", name: "Part", kind: "particulier", locale: "en" })).user;
    const a = await orders.placeOrder(t.deps, part, "site-vitrine", { ...request, waiveWithdrawal: true });
    const b = await orders.placeOrder(t.deps, part, "site-vitrine", request);
    const c = await orders.placeOrder(t.deps, t.client, "site-vitrine", { ...request, waiveWithdrawal: true });
    assert.ok(a.withdrawalWaiverAt);
    assert.equal(b.withdrawalWaiverAt, null);
    assert.equal(c.withdrawalWaiverAt, null);
    await orders.startPayment(t.deps, part, a.id);
    assert.equal(t.gateway.checkouts[0]!.locale, "en");
    assert.match(t.gateway.checkouts[0]!.successUrl, /\/en\/compte\/commandes\//);
  });

  it("le client peut annuler avant de payer, plus après", async () => {
    const t = await setup();
    const a = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.equal((await orders.cancelByClient(t.deps, t.client, a.id)).status, "cancelled");
    const b = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await orders.startPayment(t.deps, t.client, b.id);
    await handlePaymentEvent(t.deps, paid("cs_1", 29700));
    await assert.rejects(orders.cancelByClient(t.deps, t.client, b.id), code("invalid_transition"));
  });
});

describe("options", () => {
  it("garde les options cochées, en français et en anglais, et ignore celles qui n'existent pas", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "sur-mesure", { ...request, options: [0, 0, 5, -1] });
    assert.deepEqual(o.options, [{ fr: "Automatisation IA", en: "AI automation", priceCents: 0 }]);
    assert.equal(o.priceCents, null, "sur devis : le prix reste à chiffrer");
    assert.match(t.mailer.to("jeremy@alpentic.test")[0]!.text, /Options : Automatisation IA/);
    const sans = await orders.placeOrder(t.deps, t.client, "site-vitrine", { ...request, options: [0] });
    assert.deepEqual(sans.options, [], "une offre sans option n'en garde aucune");
  });

  it("ajoute le prix des options payantes cochées au prix du site, et l'acompte suit", async () => {
    const t = await setup();
    await t.deps.repos.offers.create({ ...vitrine, slug: "vitrine-crm", optionsFr: ["Formulaire relié à votre CRM"], optionsEn: ["Form linked to your CRM"], optionsPriceCents: [19000] });
    const avec = await orders.placeOrder(t.deps, t.client, "vitrine-crm", { ...request, options: [0] });
    assert.equal(avec.priceCents, 99000 + 19000);
    assert.deepEqual(avec.options, [{ fr: "Formulaire relié à votre CRM", en: "Form linked to your CRM", priceCents: 19000 }]);
    await orders.startPayment(t.deps, t.client, avec.id);
    assert.equal(t.gateway.checkouts.at(-1)!.amountCents, 35400, "acompte de 30 % sur 1 180 €");
    const sans = await orders.placeOrder(t.deps, t.client, "vitrine-crm", request);
    assert.equal(sans.priceCents, 99000, "option non cochée : prix du site seul");
  });
});

describe("échanges sur une commande", () => {
  it("le client complète son projet : message gardé sur la commande, Jérémy prévenu et peut répondre directement", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    t.mailer.sent.length = 0;
    await sendClientMessage(t.deps, t.client, o.id, "  Voici notre logo et nos horaires d'été.  ");
    const toAdmin = t.mailer.to("jeremy@alpentic.test")[0]!;
    assert.match(toAdmin.subject, /Message de Jo · AL-2026-0001/);
    assert.match(toAdmin.text, /notre logo/);
    assert.equal(toAdmin.replyTo, "jo@chalet.fr", "Jérémy répond d'un clic au client");
    const { messages } = await orders.myOrder(t.deps, t.client, o.id);
    assert.deepEqual(messages.map((m) => [m.author, m.body]), [["client", "Voici notre logo et nos horaires d'été."]]);
  });

  it("Jérémy écrit au client : e-mail dans sa langue, message visible dans son espace", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await sendAdminMessage(t.deps, t.me, o.id, "Pouvez-vous m'envoyer vos photos ?");
    const mail = t.mailer.to("jo@chalet.fr").at(-1)!;
    assert.match(mail.subject, /À propos de votre projet · AL-2026-0001/);
    assert.match(mail.text, /vos photos/);
    assert.match(mail.text, /\/compte\/commandes\//);
    assert.equal(mail.replyTo, "jeremy@alpentic.test");
    const detail = await admin.orderDetail(t.deps, t.me, o.id);
    assert.equal(detail.messages[0]!.author, "admin");
  });

  it("refuse un message vide, trop long, ou sur la commande d'un autre ; l'admin seul répond", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await assert.rejects(sendClientMessage(t.deps, t.client, o.id, "   "), code("message_empty"));
    await assert.rejects(sendClientMessage(t.deps, t.client, o.id, "x".repeat(4001)), code("message_too_long"));
    const other = (await auth.signup(t.deps, { email: "autre@x.fr", password: "motdepasse-solide", name: "Autre", kind: "particulier", locale: "fr" })).user;
    await assert.rejects(sendClientMessage(t.deps, other, o.id, "Bonjour"), code("not_found"));
    await assert.rejects(sendAdminMessage(t.deps, t.client, o.id, "Bonjour"), code("forbidden"));
    assert.equal(t.mem.state.messages.length, 0);
  });
});

describe("offre de lancement", () => {
  async function withLaunch(slots: number) {
    const t = await setup();
    const offer = (await t.deps.repos.offers.bySlug("site-vitrine"))!;
    await admin.updateOffer(t.deps, t.me, offer.id, { ...vitrine, launchPriceCents: 69000, launchPerkFr: "Bonus", launchPerkEn: "" });
    await admin.updateSettings(t.deps, t.me, { depositPct: 30, vatRate: 0, previewDomain: "apercu.alpentic.com", ordersOpen: true, launchEndsOn: "2027-03-31", launchSlots: slots, agenda: DEFAULT_AGENDA });
    return t;
  }

  it("la commande prend le prix de lancement et occupe une place ; ensuite, le prix normal revient", async () => {
    const t = await withLaunch(2);
    const c1 = await orders.catalog(t.deps);
    const v = c1.offers.find((o) => o.slug === "site-vitrine")!;
    assert.deepEqual([v.totalCents, v.normalTotalCents, v.launch, c1.launch.remaining], [69000, 99000, true, 2]);
    const a = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    const b = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    const c = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.deepEqual([a, b, c].map((o) => [o.priceCents, o.launch]), [[69000, true], [69000, true], [99000, false]]);
    assert.equal((await orders.catalog(t.deps)).launch.active, false);
    // L'acompte est calculé sur le prix de lancement
    await orders.startPayment(t.deps, t.client, a.id);
    assert.equal(t.gateway.checkouts[0]!.amountCents, 20700);
  });

  it("une commande annulée libère sa place", async () => {
    const t = await withLaunch(1);
    const a = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await orders.cancelByClient(t.deps, t.client, a.id);
    const b = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.equal(b.launch, true);
  });

  it("après le dernier jour, plus de prix de lancement", async () => {
    const t = await withLaunch(10);
    t.clock.t = new Date("2027-04-01T08:00:00Z");
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.deepEqual([o.priceCents, o.launch], [99000, false]);
  });
});

describe("rendez-vous (automatisations)", () => {
  const automation: OfferInput = { ...vitrine, slug: "automatisation", category: "automation", nameFr: "Automatisation", nameEn: "Automation", priceCents: 49000, launchPriceCents: 34300, quoteOnly: true, position: 10 };

  async function withAgenda(launchSlots: number | null = null) {
    const t = await setup();
    await t.deps.repos.offers.create(automation);
    await admin.updateSettings(t.deps, t.me, { depositPct: 30, vatRate: 0, previewDomain: "apercu.alpentic.com", ordersOpen: true, launchEndsOn: launchSlots === null ? null : "2027-03-31", launchSlots, agenda: DEFAULT_AGENDA });
    t.mailer.sent.length = 0;
    return t;
  }

  it("réserve un créneau libre : confirmation au client avec lien d'agenda, alerte à Jérémy, créneau retiré", async () => {
    const t = await withAgenda();
    const opts = await bookingOptions(t.deps);
    assert.deepEqual(opts.offers.map((o) => o.slug), ["automatisation"], "seules les automatisations se réservent");
    const slot = opts.slots[0]!;
    const b = await bookCall(t.deps, t.client, { offerSlug: "automatisation", format: "video", startsAt: slot.startsAt.toISOString(), topic: "Nos devis" });
    assert.equal(b.offerNameFr, "Automatisation");
    assert.equal(b.durationMin, 30);
    const confirm = t.mailer.to("jo@chalet.fr")[0]!;
    assert.match(confirm.subject, /Rendez-vous confirmé/);
    assert.match(confirm.text, /calendar\.google\.com/);
    assert.match(confirm.text, /visio/);
    const alert = t.mailer.to("jeremy@alpentic.test")[0]!;
    assert.match(alert.text, /Nos devis/);
    assert.equal(alert.replyTo, "jo@chalet.fr");
    assert.ok(!(await bookingOptions(t.deps)).slots.some((s) => s.startsAt.getTime() === slot.startsAt.getTime()));
    assert.equal((await myUpcomingBookings(t.deps, t.client)).length, 1);
  });

  it("refuse un créneau déjà pris, hors des disponibilités, ou trop proche", async () => {
    const t = await withAgenda();
    const slot = (await bookingOptions(t.deps)).slots[0]!;
    await bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: slot.startsAt.toISOString(), topic: "" });
    await assert.rejects(bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: slot.startsAt.toISOString(), topic: "" }), code("slot_unavailable"));
    await assert.rejects(bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: "2026-12-07T02:00:00Z", topic: "" }), code("slot_unavailable"), "3 h du matin");
    await assert.rejects(bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: "2026-12-04T13:00:00Z", topic: "" }), code("slot_unavailable"), "moins de 24 h");
    await assert.rejects(bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: "pas une date", topic: "" }), code("slot_unavailable"));
  });

  it("un sujet qui n'est pas une automatisation est ignoré ; une automatisation ne se commande pas en ligne", async () => {
    const t = await withAgenda();
    const slot = (await bookingOptions(t.deps)).slots[0]!;
    const b = await bookCall(t.deps, t.client, { offerSlug: "site-vitrine", format: "phone", startsAt: slot.startsAt.toISOString(), topic: "" });
    assert.equal(b.offerId, null);
    await assert.rejects(orders.placeOrder(t.deps, t.client, "automatisation", request), code("offer_unavailable"));
  });

  it("annulation : par le client (le créneau se libère) ou par Jérémy (le client est prévenu)", async () => {
    const t = await withAgenda();
    const [s1, s2] = (await bookingOptions(t.deps)).slots;
    const a = await bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: s1!.startsAt.toISOString(), topic: "" });
    await cancelBookingByClient(t.deps, t.client, a.id);
    assert.ok((await bookingOptions(t.deps)).slots.some((s) => s.startsAt.getTime() === s1!.startsAt.getTime()), "créneau libéré");
    await assert.rejects(cancelBookingByClient(t.deps, t.client, a.id), code("invalid_transition"));
    const b = await bookCall(t.deps, t.client, { offerSlug: null, format: "phone", startsAt: s2!.startsAt.toISOString(), topic: "" });
    await assert.rejects(setBookingStatus(t.deps, t.client, b.id, "cancelled"), code("forbidden"));
    await setBookingStatus(t.deps, t.me, b.id, "cancelled");
    assert.match(t.mailer.to("jo@chalet.fr").at(-1)!.subject, /Rendez-vous annulé/);
  });

  it("les places de l'offre de lancement sont partagées entre sites et rendez-vous", async () => {
    const t = await withAgenda(2);
    const offer = (await t.deps.repos.offers.bySlug("site-vitrine"))!;
    await admin.updateOffer(t.deps, t.me, offer.id, { ...vitrine, launchPriceCents: 69000 });
    const slot = (await bookingOptions(t.deps)).slots[0]!;
    const b = await bookCall(t.deps, t.client, { offerSlug: "automatisation", format: "phone", startsAt: slot.startsAt.toISOString(), topic: "" });
    assert.equal(b.launch, true);
    assert.match(t.mailer.to("jo@chalet.fr")[0]!.text, /offre de lancement/);
    const o1 = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    const o2 = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.deepEqual([o1.launch, o2.launch], [true, false], "2 places : un rendez-vous + une commande");
    const auto = await orders.catalog(t.deps, "automation");
    assert.equal(auto.launch.active, false);
  });
});

describe("commande sur devis", () => {
  it("attend le prix de Jérémy avant de demander l'acompte", async () => {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "sur-mesure", request);
    assert.equal(order.status, "quote_requested");
    assert.equal(order.priceCents, null);
    await assert.rejects(orders.startPayment(t.deps, t.client, order.id), code("nothing_to_pay"));
    assert.match(t.mailer.to("jeremy@alpentic.test")[0]!.subject, /Demande de devis/);

    await assert.rejects(admin.setPrice(t.deps, t.client, order.id, 320000, 40), code("forbidden"));
    const priced = await admin.setPrice(t.deps, t.me, order.id, 320000, 40);
    assert.equal(priced.status, "pending_deposit");
    assert.match(t.mailer.to("jo@chalet.fr").at(-1)!.text, /1\s?280\s?€/);
    await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(t.gateway.checkouts[0]!.amountCents, 128000);
  });
});

describe("devis préparé par Jérémy", () => {
  const automation: OfferInput = { ...vitrine, slug: "automatisation", category: "automation", nameFr: "Automatisation", nameEn: "Automation", priceCents: 49000, quoteOnly: true, hostingYearlyCents: 0, position: 3 };
  const quote = (customerId: string, offerId: string) => ({ customerId, offerId, projectName: "Formulaire de commande", brief: "Formulaire FR/EN, confirmation automatique", priceCents: 49000, depositPct: 50 });

  it("crée un devis pour une automatisation, payable dans l'espace du client après acceptation des CGV", async () => {
    const t = await setup();
    const offer = (await t.deps.repos.offers.create(automation))!;
    const order = await admin.createQuote(t.deps, t.me, quote(t.client.id, offer.id));
    assert.equal(order.status, "pending_deposit");
    assert.equal(order.priceCents, 49000);
    assert.equal(order.hostingYearlyCents, 0, "pas d'hébergement pour une automatisation");
    assert.equal(order.termsAcceptedAt, null);
    assert.equal(t.mailer.to("jo@chalet.fr").length, 1, "le client reçoit son devis");
    assert.deepEqual((await orders.myOrders(t.deps, t.client)).map((o) => o.id), [order.id]);
    assert.equal((await orders.myOrder(t.deps, t.client, order.id)).category, "automation");

    // Pas de paiement sans les CGV
    await assert.rejects(orders.startPayment(t.deps, t.client, order.id), code("terms_required"));
    await assert.rejects(orders.startPayment(t.deps, t.client, order.id, { acceptTerms: false, waiveWithdrawal: true }), code("terms_required"));
    assert.equal(t.gateway.checkouts.length, 0);

    await orders.startPayment(t.deps, t.client, order.id, { acceptTerms: true, waiveWithdrawal: true });
    assert.equal(t.gateway.checkouts[0]!.amountCents, 24500);
    const after = (await t.deps.repos.orders.byId(order.id))!;
    assert.ok(after.termsAcceptedAt);
    assert.equal(after.withdrawalWaiverAt, null, "un pro ne renonce à rien");

    // CGV déjà acceptées : la page de paiement se rouvre sans redemander
    await orders.startPayment(t.deps, t.client, order.id);
  });

  it("un particulier peut renoncer au délai de rétractation au moment de payer", async () => {
    const t = await setup();
    const perso = (await auth.signup(t.deps, { email: "lea@perso.fr", password: "motdepasse-solide", name: "Léa", kind: "particulier", company: "", locale: "fr" })).user;
    const offer = (await t.deps.repos.offers.create(automation))!;
    const order = await admin.createQuote(t.deps, t.me, quote(perso.id, offer.id));
    await orders.startPayment(t.deps, perso, order.id, { acceptTerms: true, waiveWithdrawal: true });
    assert.ok((await t.deps.repos.orders.byId(order.id))!.withdrawalWaiverAt);
  });

  it("réservé à l'admin, et refuse un prix, un client ou une offre invalides", async () => {
    const t = await setup();
    const offer = (await t.deps.repos.offers.create(automation))!;
    await assert.rejects(admin.createQuote(t.deps, t.client, quote(t.client.id, offer.id)));
    await assert.rejects(admin.createQuote(t.deps, t.me, { ...quote(t.client.id, offer.id), priceCents: 0 }), code("invalid_price"));
    await assert.rejects(admin.createQuote(t.deps, t.me, { ...quote(t.client.id, offer.id), depositPct: 0 }), code("invalid_deposit"));
    await assert.rejects(admin.createQuote(t.deps, t.me, quote("999", offer.id)), code("not_found"));
    await assert.rejects(admin.createQuote(t.deps, t.me, quote(t.client.id, "999")), code("offer_unavailable"));
    assert.equal((await orders.myOrders(t.deps, t.client)).length, 0);
  });
});

describe("échéancier (projet livré par étapes)", () => {
  const automation: OfferInput = { ...vitrine, slug: "automatisation-pme", category: "automation", nameFr: "Automatisation", nameEn: "Automation", priceCents: 49000, quoteOnly: true, hostingYearlyCents: 0, position: 3 };
  const plan = (customerId: string, offerId: string) => ({
    customerId,
    offerId,
    projectName: "Devis, relances et factures",
    brief: "Trois lots",
    priceCents: 300000,
    depositPct: 30,
    milestones: [
      { label: "Lot 1 : demande → devis automatique", pct: 30 },
      { label: "Lot 2 : relances et factures", pct: 30 },
      { label: "Recette finale", pct: 10 },
    ],
  });

  it("parcours complet : acompte, chaque étape livrée puis payée, la dernière termine le projet", async () => {
    const t = await setup();
    const offer = (await t.deps.repos.offers.create(automation))!;
    const order = await admin.createQuote(t.deps, t.me, plan(t.client.id, offer.id));
    const [m1, m2, m3] = (await orders.myOrder(t.deps, t.client, order.id)).milestones;
    assert.deepEqual([m1!.pct, m2!.pct, m3!.pct], [30, 30, 10]);

    // Acompte : 30 % de 3 000 €, et pas d'aperçu de site pour une automatisation
    await orders.startPayment(t.deps, t.client, order.id, { acceptTerms: true, waiveWithdrawal: false });
    assert.equal(t.gateway.checkouts[0]!.amountCents, 90000);
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 90000)), "advanced");
    assert.equal((await t.deps.repos.orders.byId(order.id))!.status, "in_progress");
    assert.equal(t.mem.state.jobs.length, 0, "pas d'instance de site pour une automatisation");

    // Rien à payer tant qu'aucune étape n'est livrée ; on ne saute pas d'étape
    await assert.rejects(orders.startPayment(t.deps, t.client, order.id), code("nothing_to_pay"));
    await assert.rejects(admin.markMilestoneReady(t.deps, t.me, order.id, m2!.id), code("invalid_transition"));
    await assert.rejects(admin.markDelivered(t.deps, t.me, order.id, "https://x.test"), code("invalid_transition"));

    // Étape 1 livrée : le client est prévenu du montant, il paie, l'étape est validée
    t.mailer.sent.length = 0;
    await admin.markMilestoneReady(t.deps, t.me, order.id, m1!.id);
    assert.match(t.mailer.to("jo@chalet.fr")[0]!.text, /900/);
    await assert.rejects(admin.markMilestoneReady(t.deps, t.me, order.id, m2!.id), code("invalid_transition"), "une étape à la fois");
    await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(t.gateway.checkouts[1]!.amountCents, 90000);
    assert.match(t.gateway.checkouts[1]!.description, /Étape 1 : Lot 1/);
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_2", 90000)), "advanced");
    assert.equal((await t.deps.repos.orders.byId(order.id))!.status, "in_progress");

    // Étape 2, puis la recette finale (la dernière absorbe l'arrondi)
    await admin.markMilestoneReady(t.deps, t.me, order.id, m2!.id);
    await orders.startPayment(t.deps, t.client, order.id);
    await handlePaymentEvent(t.deps, paid("cs_3", 90000));
    await admin.markMilestoneReady(t.deps, t.me, order.id, m3!.id);
    await orders.startPayment(t.deps, t.client, order.id);
    assert.equal(t.gateway.checkouts[3]!.amountCents, 30000);
    t.mailer.sent.length = 0;
    await handlePaymentEvent(t.deps, paid("cs_4", 30000));

    const done = (await t.deps.repos.orders.byId(order.id))!;
    assert.equal(done.status, "completed");
    assert.ok(done.completedAt);
    assert.match(t.mailer.to("jo@chalet.fr")[0]!.subject, /Projet terminé/);
    const paidTotal = (await t.deps.repos.payments.listByOrder(order.id)).filter((p) => p.status === "paid").reduce((s, p) => s + p.amountCents, 0);
    assert.equal(paidTotal, 300000, "acompte + étapes = prix, au centime près");
  });

  it("refuse un échéancier qui ne fait pas 100 % ou mal écrit", async () => {
    const t = await setup();
    const offer = (await t.deps.repos.offers.create(automation))!;
    const q = plan(t.client.id, offer.id);
    await assert.rejects(admin.createQuote(t.deps, t.me, { ...q, milestones: q.milestones.slice(0, 2) }), code("milestones_total"));
    await assert.rejects(admin.createQuote(t.deps, t.me, { ...q, milestones: [{ label: "x", pct: 70 }] }), code("invalid_milestones"));
    const { parseMilestones } = await import("../../shop/domain/milestone.ts");
    assert.deepEqual(parseMilestones("30 | Lot 1\n 40 % ; Lot 2 \n\n"), [{ pct: 30, label: "Lot 1" }, { pct: 40, label: "Lot 2" }]);
    assert.throws(() => parseMilestones("Lot sans pourcentage"), code("invalid_milestones"));
  });

  it("un paiement d'étape sur une commande annulée est signalé, pas appliqué", async () => {
    const t = await setup();
    const offer = (await t.deps.repos.offers.create(automation))!;
    const order = await admin.createQuote(t.deps, t.me, plan(t.client.id, offer.id));
    await orders.startPayment(t.deps, t.client, order.id, { acceptTerms: true, waiveWithdrawal: false });
    await handlePaymentEvent(t.deps, paid("cs_1", 90000));
    const [m1] = (await orders.myOrder(t.deps, t.client, order.id)).milestones;
    await admin.markMilestoneReady(t.deps, t.me, order.id, m1!.id);
    await orders.startPayment(t.deps, t.client, order.id);
    await admin.cancel(t.deps, t.me, order.id, "le client arrête");
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_2", 90000)), "needs_attention");
  });
});

describe("paiements (webhooks)", () => {
  async function withPending() {
    const t = await setup();
    const order = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await orders.startPayment(t.deps, t.client, order.id);
    return { ...t, order };
  }

  it("un événement rejoué n'a aucun effet", async () => {
    const t = await withPending();
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 29700)), "advanced");
    const mails = t.mailer.sent.length;
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 29700)), "duplicate");
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 29700, "evt_autre")), "ignored");
    assert.equal(t.mem.state.jobs.length, 1);
    assert.equal(t.mailer.sent.length, mails);
  });

  it("une session inconnue est ignorée", async () => {
    const t = await withPending();
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_inconnue", 1)), "unknown_session");
  });

  it("un montant différent ne fait pas avancer la commande et prévient Jérémy", async () => {
    const t = await withPending();
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 100)), "needs_attention");
    assert.equal((await t.deps.repos.orders.byId(t.order.id))!.status, "pending_deposit");
    assert.equal(t.mem.state.jobs.length, 0);
    assert.match(t.mailer.to("jeremy@alpentic.test").at(-1)!.subject, /À vérifier/);
  });

  it("un paiement reçu sur une commande annulée est signalé, pas appliqué", async () => {
    const t = await withPending();
    await orders.cancelByClient(t.deps, t.client, t.order.id);
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 29700)), "needs_attention");
    assert.equal((await t.deps.repos.orders.byId(t.order.id))!.status, "cancelled");
    assert.equal(t.mem.state.jobs.length, 0);
    assert.match(t.mailer.to("jeremy@alpentic.test").at(-1)!.text, /rembourser/);
  });

  it("paiement différé (virement SEPA) : en cours, puis encaissé", async () => {
    const t = await withPending();
    await handlePaymentEvent(t.deps, { id: "e1", type: "processing", sessionId: "cs_1", paymentId: "pi", invoiceId: null, amountCents: 29700 });
    assert.equal(t.mem.state.payments[0]!.status, "processing");
    assert.equal((await t.deps.repos.orders.byId(t.order.id))!.status, "pending_deposit");
    await handlePaymentEvent(t.deps, paid("cs_1", 29700, "e2"));
    assert.equal((await t.deps.repos.orders.byId(t.order.id))!.status, "in_progress");
  });

  it("un échec ou une expiration ne change que le paiement", async () => {
    const t = await withPending();
    await handlePaymentEvent(t.deps, { id: "e1", type: "expired", sessionId: "cs_1", paymentId: null, invoiceId: null, amountCents: null });
    assert.equal(t.mem.state.payments[0]!.status, "expired");
    assert.equal((await t.deps.repos.orders.byId(t.order.id))!.status, "pending_deposit");
  });

  it("si le traitement échoue, rien n'est enregistré et l'événement pourra être rejoué", async () => {
    const t = await withPending();
    const enqueue = t.deps.repos.jobs.enqueue;
    t.deps.repos.jobs.enqueue = async () => {
      throw new Error("panne");
    };
    await assert.rejects(handlePaymentEvent(t.deps, paid("cs_1", 29700)), /panne/);
    assert.equal((await t.deps.repos.orders.byId(t.order.id))!.status, "pending_deposit");
    assert.equal(t.mem.state.payments[0]!.status, "pending");
    t.deps.repos.jobs.enqueue = enqueue;
    assert.equal(await handlePaymentEvent(t.deps, paid("cs_1", 29700)), "advanced");
  });
});

describe("admin", () => {
  it("tout est réservé à l'admin vérifié", async () => {
    const t = await setup();
    for (const call of [
      () => admin.listOrders(t.deps, t.client),
      () => admin.listOffers(t.deps, null),
      () => admin.getSettings(t.deps, t.client),
      () => admin.listCustomers(t.deps, t.client),
      () => admin.updateSettings(t.deps, t.client, { depositPct: 50, vatRate: 0, previewDomain: "a.b", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA }),
    ]) {
      await assert.rejects(call());
    }
  });

  it("change l'acompte par défaut, appliqué aux nouvelles commandes seulement", async () => {
    const t = await setup();
    const before = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await admin.updateSettings(t.deps, t.me, { depositPct: 20, vatRate: 20, previewDomain: "apercu.alpentic.com", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA });
    const after = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.equal(before.depositPct, 30);
    assert.equal(before.vatRate, 0);
    assert.equal(after.depositPct, 20);
    assert.equal(after.vatRate, 20);
  });

  it("un acompte propre à l'offre l'emporte sur le réglage général", async () => {
    const t = await setup();
    const offer = (await t.deps.repos.offers.bySlug("site-vitrine"))!;
    await admin.updateOffer(t.deps, t.me, offer.id, { ...vitrine, depositPct: 50 });
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    assert.equal(o.depositPct, 50);
  });

  it("refuse deux offres avec le même slug", async () => {
    const t = await setup();
    await assert.rejects(admin.createOffer(t.deps, t.me, vitrine), code("invalid_slug"));
    const created = await admin.createOffer(t.deps, t.me, { ...vitrine, slug: "boutique", nameFr: "Boutique" });
    await assert.rejects(admin.updateOffer(t.deps, t.me, created.id, { ...vitrine, slug: "sur-mesure" }), code("invalid_slug"));
  });

  it("retouches : un site livré repart en production, puis est relivré", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await orders.startPayment(t.deps, t.client, o.id);
    await handlePaymentEvent(t.deps, paid("cs_1", 29700));
    await admin.markDelivered(t.deps, t.me, o.id, "https://x.apercu.alpentic.com");
    assert.equal((await admin.reopen(t.deps, t.me, o.id)).status, "in_progress");
    await assert.rejects(orders.startPayment(t.deps, t.client, o.id), code("nothing_to_pay"));
    await admin.markDelivered(t.deps, t.me, o.id, "https://x.apercu.alpentic.com");
  });

  it("ne livre pas une commande dont l'acompte n'est pas payé", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await assert.rejects(admin.markDelivered(t.deps, t.me, o.id, "https://x.fr"), code("invalid_transition"));
  });

  it("annule une commande payée : tâche de destruction et trace du montant à rembourser", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await orders.startPayment(t.deps, t.client, o.id);
    await handlePaymentEvent(t.deps, paid("cs_1", 29700));
    await admin.cancel(t.deps, t.me, o.id, "Le client renonce");
    assert.equal(t.mem.state.jobs.at(-1)!.kind, "instance.destroy");
    const entry = t.mem.state.audit.find((a) => a.action === "order.cancelled")!;
    assert.equal(entry.data!.paidCents, 29700);
    assert.match(t.mailer.to("jo@chalet.fr").at(-1)!.subject, /annulée/);
    await assert.rejects(admin.cancel(t.deps, t.me, o.id, ""), code("invalid_transition"));
  });

  it("le détail d'une commande donne paiements et journal", async () => {
    const t = await setup();
    const o = await orders.placeOrder(t.deps, t.client, "site-vitrine", request);
    await admin.saveNote(t.deps, t.me, o.id, "Rappeler lundi");
    const d = await admin.orderDetail(t.deps, t.me, o.id);
    assert.equal(d.order.customer.email, "jo@chalet.fr");
    assert.equal(d.order.adminNote, "Rappeler lundi");
    assert.equal(d.audit[0]!.action, "order.placed");
    await assert.rejects(admin.orderDetail(t.deps, t.me, "999"), code("not_found"));
  });
});
