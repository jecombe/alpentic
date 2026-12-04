// Adaptateurs Drizzle sur une vraie base PostgreSQL. Ignorés sans TEST_DATABASE_URL.
//   docker run -d --name alpentic-pg -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:18-alpine
//   TEST_DATABASE_URL=postgres://postgres:test@localhost:54329/postgres npm test
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_AGENDA } from "../../shop/domain/booking.ts";
import { sql } from "drizzle-orm";
import { createDb, runMigrations, type Db } from "../../shop/adapters/drizzle/client.ts";
import { drizzleRepos, drizzleTransactor } from "../../shop/adapters/drizzle/repositories.ts";
import { drizzleSalesTeam } from "../../shop/adapters/drizzle/sales-team.ts";
import { scryptHasher } from "../../shop/adapters/security/scrypt.ts";
import { randomTokens } from "../../shop/adapters/security/tokens.ts";
import * as auth from "../../shop/application/auth.ts";
import * as orders from "../../shop/application/orders.ts";
import * as admin from "../../shop/application/admin.ts";
import { handlePaymentEvent } from "../../shop/application/payments.ts";
import { sendAdminMessage, sendClientMessage } from "../../shop/application/messages.ts";
import { FakeClock, FakeGateway, FakeLimiter, FakeMailer, testConfig } from "../../shop/testing/memory.ts";
import type { Deps } from "../../shop/ports/index.ts";

const url = process.env.TEST_DATABASE_URL;
const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;

describe("adaptateurs Drizzle (PostgreSQL)", { skip: !url && "TEST_DATABASE_URL absent" }, () => {
  let db: Db;
  let close: () => Promise<void>;
  let deps: Deps;
  let gateway: FakeGateway;
  let mailer: FakeMailer;

  before(async () => {
    ({ db, close } = createDb(url!, 3));
    await db.execute(sql`DROP SCHEMA IF EXISTS shop CASCADE`);
    await runMigrations(db);
    // Deux fois : les migrations ne se rejouent pas
    await runMigrations(db);
    gateway = new FakeGateway();
    mailer = new FakeMailer();
    deps = {
      repos: drizzleRepos(db),
      tx: drizzleTransactor(db),
      hasher: scryptHasher({ N: 2 ** 10, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }),
      tokens: randomTokens,
      payments: gateway,
      mailer,
      clock: new FakeClock(new Date()),
      limiter: new FakeLimiter(100),
      sales: drizzleSalesTeam(db),
      config: testConfig,
    };
  });

  it("lit les droits de l'équipe commerciale dans public.sellers (table de la prospection)", async () => {
    const team = drizzleSalesTeam(db);
    await db.execute(sql`DROP TABLE IF EXISTS public.sellers`);
    assert.equal(await team.quoterByEmail("simon@x.fr"), null, "sans la table, personne n'a le droit");
    // Mêmes colonnes utiles que prospect/src/db/migrations/0001_sellers.sql
    await db.execute(sql`CREATE TABLE public.sellers (id serial PRIMARY KEY, name text NOT NULL, email text UNIQUE, active boolean NOT NULL DEFAULT true, rights text[] NOT NULL DEFAULT ARRAY['prendre']::text[])`);
    try {
      await db.execute(sql`INSERT INTO public.sellers (name, email, rights, active) VALUES
        ('Simon', 'simon@x.fr', ARRAY['prendre','devis'], true),
        ('Paul', 'paul@x.fr', ARRAY['prendre'], true),
        ('Parti', 'parti@x.fr', ARRAY['devis'], false)`);
      assert.deepEqual(await team.quoterByEmail(" Simon@X.fr "), { name: "Simon" });
      assert.equal(await team.quoterByEmail("paul@x.fr"), null, "sans le droit « devis »");
      assert.equal(await team.quoterByEmail("parti@x.fr"), null, "désactivé");
      assert.equal(await team.quoterByEmail("' OR 1=1 --"), null);
    } finally {
      await db.execute(sql`DROP TABLE public.sellers`);
    }
  });

  after(async () => close?.());

  it("les migrations posent les offres et réglages de départ", async () => {
    const offers = await deps.repos.offers.list({ activeOnly: true, category: "web" });
    assert.deepEqual(offers.map((o) => o.slug), ["page-de-lancement", "site-vitrine", "sur-mesure"]);
    const auto = await deps.repos.offers.list({ activeOnly: true, category: "automation" });
    assert.deepEqual(auto.map((o) => [o.slug, o.priceCents, o.launchPriceCents]), [["mise-en-place", 29000, 20300], ["automatisation", 49000, 34300], ["assistant", 79000, 55300]]);
    // Grille du 4 décembre 2026 : vitrine à 1 290 €, option CRM à 190 €, hébergement 100 €/an
    assert.equal(offers[1]!.priceCents, 129000);
    assert.deepEqual(offers[1]!.includesEn.length, 4);
    assert.deepEqual([offers[1]!.optionsFr, offers[1]!.optionsPriceCents], [["Formulaire relié à votre CRM"], [19000]]);
    assert.deepEqual(offers.map((o) => o.hostingYearlyCents), [10000, 10000, 10000]);
    assert.ok(offers[2]!.includesFr.includes("Espace client ou CRM sur mesure"));
    assert.ok(auto[2]!.includesFr.includes("Garantie 30 jours") && !auto[2]!.includesFr.some((l) => l.includes("chaque semaine")));
    assert.equal(offers[2]!.quoteOnly, true);
    assert.deepEqual([offers[2]!.optionsFr, offers[2]!.optionsEn, offers[2]!.optionsPriceCents], [["Automatisation IA"], ["AI automation"], [0]]);
    // Référencement : de base sur la page de lancement, poussé sur les deux autres
    assert.ok(offers[0]!.includesFr.includes("Référencement de base inclus"));
    assert.ok(offers[1]!.includesFr.some((l) => l.startsWith("Référencement poussé")));
    assert.ok(offers[2]!.includesEn.includes("Advanced SEO included"));
    assert.deepEqual(await deps.repos.settings.get(), { depositPct: 30, vatRate: 0, previewDomain: "apercu.alpentic.com", ordersOpen: true, launchEndsOn: "2027-03-31", launchSlots: 10, agenda: DEFAULT_AGENDA });
    // Offre de lancement posée par les migrations : 350 € / 690 € / 1 750 €
    assert.deepEqual(offers.map((o) => o.launchPriceCents), [35000, 69000, 175000]);
    assert.match(offers[0]!.launchPerkFr, /fiche Google Business/);
  });

  it("parcours complet sur la vraie base, du compte au solde", async () => {
    const s = await auth.signup(deps, { email: "Jo@Chalet.fr", password: "motdepasse-solide", name: "Jo", kind: "pro", company: "Chalet SAS", siret: "12345678900012", locale: "fr" });
    assert.match(s.user.id, /^\d+$/);
    await assert.rejects(auth.signup(deps, { email: "jo@chalet.FR", password: "motdepasse-solide", name: "Jo", kind: "particulier", locale: "fr" }), code("email_taken"));
    const logged = await auth.login(deps, { email: "jo@chalet.fr", password: "motdepasse-solide", ip: "x" });
    const me = (await auth.currentUser(deps, logged.token))!;
    assert.equal(me.siret, "12345678900012");

    await auth.signup(deps, { email: "jeremy@alpentic.test", password: "motdepasse-admin", name: "Jérémy", kind: "pro", company: "Alpentic", locale: "fr" });
    const verifyLink = mailer.to("jeremy@alpentic.test")[0]!.text;
    const adminUser = await auth.verifyEmail(deps, /t=([\w-]+)/.exec(verifyLink)![1]!);
    assert.equal(adminUser.role, "admin");

    await admin.updateSettings(deps, adminUser, { depositPct: 30, vatRate: 20, previewDomain: "apercu.alpentic.com", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA });
    const order = await orders.placeOrder(deps, me, "site-vitrine", { projectName: "Chalet Les Cimes", brief: "", domainMode: "own", domain: "chalet-cimes.fr", acceptTerms: true, waiveWithdrawal: false });
    assert.match(order.number, /^AL-\d{4}-0001$/);
    assert.equal(order.vatRate, 20);
    assert.equal(order.previewHost, "chalet-les-cimes-0001.apercu.alpentic.com");

    await orders.startPayment(deps, me, order.id);
    assert.equal(gateway.checkouts[0]!.amountCents, 46440); // 1 290 € HT → 1 548 € TTC, 30 %
    const ev = { id: "evt_1", type: "paid" as const, sessionId: "cs_1", paymentId: "pi_1", invoiceId: "in_1", amountCents: 46440 };
    assert.equal(await handlePaymentEvent(deps, ev), "advanced");
    assert.equal(await handlePaymentEvent(deps, ev), "duplicate");

    await admin.markDelivered(deps, adminUser, order.id, "https://chalet-les-cimes-0001.apercu.alpentic.com");
    await orders.startPayment(deps, me, order.id);
    assert.equal(gateway.checkouts[1]!.amountCents, 108360);
    assert.equal(await handlePaymentEvent(deps, { ...ev, id: "evt_2", sessionId: "cs_2", amountCents: 108360 }), "advanced");

    const { order: done, payments } = await orders.myOrder(deps, me, order.id);
    assert.equal(done.status, "completed");
    assert.deepEqual(payments.map((p) => [p.kind, p.status]), [["deposit", "paid"], ["balance", "paid"]]);
    const jobs = await db.execute<{ kind: string }>(sql`SELECT kind FROM shop.jobs ORDER BY id`);
    assert.deepEqual(jobs.map((j) => j.kind), ["instance.create", "instance.go_live"]);
    await sendClientMessage(deps, me, order.id, "Voici nos horaires.");
    await sendAdminMessage(deps, adminUser, order.id, "Merci, c'est noté.");
    const detail = await admin.orderDetail(deps, adminUser, order.id);
    assert.deepEqual(detail.messages.map((m) => m.author), ["client", "admin"]);
    assert.equal(detail.order.customer.phone, null);
    assert.ok(detail.audit.some((a) => a.action === "order.delivered"));
    assert.equal(detail.order.customer.company, "Chalet SAS");
    assert.equal((await admin.listCustomers(deps, adminUser)).find((u) => u.email === "jo@chalet.fr")!.orderCount, 1);
  });

  it("rendez-vous : un créneau ne peut être réservé qu'une fois, même en même temps", async () => {
    const user = (await auth.signup(deps, { email: "rdv@x.fr", password: "motdepasse-solide", name: "Rdv", kind: "particulier", locale: "fr" })).user;
    const startsAt = new Date("2027-01-11T09:00:00Z");
    const base = { userId: user.id, offerId: null, offerNameFr: null, offerNameEn: null, format: "video" as const, startsAt, durationMin: 30, topic: "", launch: true };
    const [a, b] = await Promise.all([deps.repos.bookings.create(base), deps.repos.bookings.create(base)]);
    assert.equal([a, b].filter(Boolean).length, 1, "l'index unique garde une seule réservation");
    const kept = (a ?? b)!;
    assert.deepEqual((await deps.repos.bookings.takenBetween(new Date("2027-01-10"), new Date("2027-01-12"))).map((d) => d.toISOString()), [startsAt.toISOString()]);
    assert.equal(await deps.repos.bookings.countLaunch(), 1);
    await deps.repos.bookings.setStatus(kept.id, "cancelled");
    assert.ok(await deps.repos.bookings.create(base), "une fois annulé, le créneau se réserve à nouveau");
    const full = await deps.repos.bookings.byId(kept.id);
    assert.equal(full!.customer.email, "rdv@x.fr");
  });

  it("une transaction qui échoue n'écrit rien", async () => {
    const before = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM shop.audit`);
    await assert.rejects(
      deps.tx(async (r) => {
        await r.audit.record({ actorId: null, orderId: null, action: "test" });
        throw new Error("échec");
      }),
    );
    const afterRows = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM shop.audit`);
    assert.equal(afterRows[0]!.n, before[0]!.n);
  });

  it("la base refuse deux encaissements pour la même étape", async () => {
    const [o] = await db.execute<{ id: string }>(sql`SELECT id FROM shop.orders LIMIT 1`);
    await assert.rejects(
      db.execute(sql`INSERT INTO shop.payments (order_id, kind, amount_cents, status) VALUES (${o!.id}, 'deposit', 1, 'paid')`),
    );
  });

  it("échéancier sur la vraie base : étapes payées une à une, chacune une seule fois", async () => {
    const me = (await deps.repos.users.byEmail("jeremy@alpentic.test"))!;
    const client = (await deps.repos.users.byEmail("jo@chalet.fr"))!;
    const offer = (await deps.repos.offers.create({
      slug: "automatisation-echeancier", category: "automation", nameFr: "Automatisation", nameEn: "Automation", pitchFr: "", pitchEn: "", includesFr: [], includesEn: [],
      optionsFr: [], optionsEn: [], optionsPriceCents: [], launchPriceCents: null, launchPerkFr: "", launchPerkEn: "", priceCents: 49000, quoteOnly: true, depositPct: null,
      hostingYearlyCents: 0, active: true, position: 9,
    }))!;
    const order = await admin.createQuote(deps, me, {
      customerId: client.id, offerId: offer.id, projectName: "Lots", brief: "", priceCents: 100000, depositPct: 40,
      milestones: [{ label: "Lot 1", pct: 35 }, { label: "Lot 2", pct: 25 }],
    });
    const pay = async () => {
      const list = await deps.repos.payments.listByOrder(order.id);
      const p = list.at(-1)!;
      return handlePaymentEvent(deps, { id: `evt_${p.providerSessionId}`, type: "paid", sessionId: p.providerSessionId!, paymentId: "pi", invoiceId: null, amountCents: p.amountCents });
    };
    await orders.startPayment(deps, client, order.id, { acceptTerms: true, waiveWithdrawal: false });
    assert.equal(await pay(), "advanced");
    const [m1, m2] = await deps.repos.milestones.forOrder(order.id);
    assert.deepEqual([m1!.position, m2!.position], [1, 2]);

    await admin.markMilestoneReady(deps, me, order.id, m1!.id);
    await orders.startPayment(deps, client, order.id);
    assert.equal(await pay(), "advanced");
    await admin.markMilestoneReady(deps, me, order.id, m2!.id);
    await orders.startPayment(deps, client, order.id);
    assert.equal(await pay(), "advanced");

    const done = (await deps.repos.orders.byId(order.id))!;
    assert.equal(done.status, "completed");
    // TVA à 20 % : 1 200 € TTC, acompte 480, étapes 420 et 300
    const paid = (await deps.repos.payments.listByOrder(order.id)).filter((p) => p.status === "paid");
    assert.deepEqual(paid.map((p) => p.amountCents), [48000, 42000, 30000]);
    assert.deepEqual(paid.map((p) => p.milestoneId), [null, m1!.id, m2!.id]);
    // Deux encaissements pour la même étape : refusé par la base
    await assert.rejects(
      db.execute(sql`INSERT INTO shop.payments (order_id, kind, milestone_id, amount_cents, status) VALUES (${order.id}, 'milestone', ${m1!.id}, 1, 'paid')`),
    );
  });

  it("un identifiant non numérique ne part pas en base", async () => {
    assert.equal(await deps.repos.orders.byId("1 OR 1=1"), null);
    assert.equal(await deps.repos.users.byId("abc"), null);
    assert.deepEqual(await deps.repos.payments.listByOrder("x"), []);
  });

  it("refuse un slug d'offre déjà pris", async () => {
    const all = await deps.repos.offers.list();
    const first = all[0]!;
    const { id: _, ...input } = first;
    assert.equal(await deps.repos.offers.update(first.id, { ...input, slug: all[1]!.slug }), false);
    assert.equal(await deps.repos.offers.create({ ...input }), null);
  });

  it("le jeton de session expiré ne connecte plus, et seul son hachage est stocké", async () => {
    const s = await auth.login(deps, { email: "jo@chalet.fr", password: "motdepasse-solide", ip: "y" });
    const rows = await db.execute<{ token_hash: string }>(sql`SELECT token_hash FROM shop.sessions`);
    assert.ok(rows.every((r) => r.token_hash !== s.token));
    (deps.clock as FakeClock).advance(31 * 864e5);
    assert.equal(await auth.currentUser(deps, s.token), null);
  });
});
