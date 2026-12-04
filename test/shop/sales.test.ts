import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as auth from "../../shop/application/auth.ts";
import * as orders from "../../shop/application/orders.ts";
import { createSellerQuote, quotableOffers, quoterOf, sellerQuotes } from "../../shop/application/sales.ts";
import { assertSellerPrice } from "../../shop/domain/sales.ts";
import type { OfferInput } from "../../shop/domain/offer.ts";
import { testDeps } from "../../shop/testing/memory.ts";

// Devis faits par un commercial (droit « devis » du tableau de bord de prospection)

const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

const vitrine: OfferInput = {
  slug: "site-vitrine", category: "web", nameFr: "Site vitrine", nameEn: "Business website", pitchFr: "", pitchEn: "", includesFr: [], includesEn: [], optionsFr: [], optionsEn: [], optionsPriceCents: [], launchPriceCents: null, launchPerkFr: "", launchPerkEn: "",
  priceCents: 129000, quoteOnly: false, depositPct: null, hostingYearlyCents: 10000, active: true, position: 1,
};

async function verified(t: ReturnType<typeof testDeps>, email: string, name: string) {
  await auth.signup(t.deps, { email, password: "motdepasse-solide", name, kind: "pro", company: "Alpentic", locale: "fr" });
  const tok = [...t.mailer.to(email)].reverse().map((m) => /t=(tok\d+)/.exec(m.text)?.[1]).find(Boolean)!;
  return auth.verifyEmail(t.deps, tok);
}

async function setup() {
  const t = testDeps();
  const offer = (await t.deps.repos.offers.create(vitrine))!;
  const old = (await t.deps.repos.offers.create({ ...vitrine, slug: "ancienne", active: false }))!;
  const client = (await auth.signup(t.deps, { email: "jo@chalet.fr", password: "motdepasse-solide", name: "Jo", kind: "pro", company: "Chalet SAS", locale: "fr" })).user;
  const simon = await verified(t, "simon@alpentic.test", "Simon");
  const admin = await verified(t, "jeremy@alpentic.test", "Jérémy");
  t.sales.quoters.set("simon@alpentic.test", "Simon");
  t.mailer.sent.length = 0;
  const input = { customerEmail: " JO@chalet.fr ", offerId: offer.id, projectName: "Site du Chalet", brief: "Cinq pages, en français et en anglais", priceCents: 150000, prospectId: 12 };
  return { ...t, offer, old, client, simon, admin, input };
}

describe("devis des commerciaux", () => {
  it("pas sous le prix de départ de l'offre", () => {
    assert.doesNotThrow(() => assertSellerPrice(129000, 129000));
    assert.throws(() => assertSellerPrice(99000, 129000), code("price_below_offer"));
    assert.throws(() => assertSellerPrice(0, 129000), code("invalid_price"));
  });

  it("un commercial autorisé crée un devis : le client le reçoit, Jérémy est prévenu", async () => {
    const t = await setup();
    assert.deepEqual(await quoterOf(t.deps, t.simon), { name: "Simon" });
    const order = await createSellerQuote(t.deps, t.simon, t.input);
    assert.equal(order.status, "pending_deposit");
    assert.equal(order.userId, t.client.id);
    assert.equal(order.depositPct, 30, "l'acompte des réglages, pas un choix du commercial");
    assert.equal(t.mailer.to("jo@chalet.fr").length, 1);
    const alert = t.mailer.to("jeremy@alpentic.test")[0]!;
    assert.match(alert.subject, /créé par Simon/);
    assert.ok(!/\bHT\b/.test(alert.text));
    const audit = await t.deps.repos.audit.forOrder(order.id);
    assert.deepEqual(audit[0]!.data, { offer: "site-vitrine", priceCents: 150000, depositPct: 30, seller: "Simon", prospectId: 12 });
    assert.deepEqual((await sellerQuotes(t.deps, t.simon)).map((o) => o.id), [order.id]);
    assert.deepEqual((await orders.myOrders(t.deps, t.client)).map((o) => o.id), [order.id], "le devis est dans l'espace du client");
  });

  it("refuse sans le droit, avec un compte non vérifié, ou un droit retiré", async () => {
    const t = await setup();
    await assert.rejects(createSellerQuote(t.deps, t.client, t.input), code("forbidden"));
    await assert.rejects(createSellerQuote(t.deps, null, t.input), code("unauthenticated"));
    await auth.signup(t.deps, { email: "paul@alpentic.test", password: "motdepasse-solide", name: "Paul", kind: "pro", company: "Alpentic", locale: "fr" });
    const paul = (await t.deps.repos.users.byEmail("paul@alpentic.test"))!;
    t.sales.quoters.set("paul@alpentic.test", "Paul");
    await assert.rejects(createSellerQuote(t.deps, paul, t.input), code("forbidden"), "adresse pas encore vérifiée");
    t.sales.quoters.delete("simon@alpentic.test");
    await assert.rejects(createSellerQuote(t.deps, t.simon, t.input), code("forbidden"));
    await assert.rejects(sellerQuotes(t.deps, t.simon), code("forbidden"));
    assert.equal(t.mem.state.orders.length, 0);
  });

  it("refuse un prix trop bas, une offre inactive, un client inconnu, un admin ou lui-même", async () => {
    const t = await setup();
    await assert.rejects(createSellerQuote(t.deps, t.simon, { ...t.input, priceCents: 50000 }), code("price_below_offer"));
    await assert.rejects(createSellerQuote(t.deps, t.simon, { ...t.input, offerId: t.old.id }), code("offer_unavailable"));
    await assert.rejects(createSellerQuote(t.deps, t.simon, { ...t.input, customerEmail: "inconnu@x.fr" }), code("customer_not_found"));
    await assert.rejects(createSellerQuote(t.deps, t.simon, { ...t.input, customerEmail: "jeremy@alpentic.test" }), code("customer_not_found"));
    await assert.rejects(createSellerQuote(t.deps, t.simon, { ...t.input, customerEmail: "simon@alpentic.test" }), code("customer_not_found"));
    assert.equal(t.mem.state.orders.length, 0);
    assert.deepEqual((await quotableOffers(t.deps, t.simon)).map((o) => o.slug), ["site-vitrine"]);
  });

  it("un commercial ne voit que ses devis, pas ceux de Jérémy ou d'un collègue", async () => {
    const t = await setup();
    const paul = await verified(t, "paul@alpentic.test", "Paul");
    t.sales.quoters.set("paul@alpentic.test", "Paul");
    const mine = await createSellerQuote(t.deps, t.simon, t.input);
    await createSellerQuote(t.deps, paul, t.input);
    assert.deepEqual((await sellerQuotes(t.deps, t.simon)).map((o) => o.id), [mine.id]);
    assert.equal(await quoterOf(t.deps, t.admin), null, "Jérémy passe par /admin/devis");
  });
});
