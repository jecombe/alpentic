import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { freshDb, getLead, insertDraft, insertLead, makeApp } from "./helpers.ts";
import type { Db } from "../src/db/index.ts";
import { canView, canWork, may, statusForStage, takeRefusal, type Actor } from "../src/sales/domain.ts";
import {
  addNote, assignLead, changeStage, consumeLogin, inviteSeller, linkTelegram, loginLink, releaseLead, renewInvite, sellerActor, setSellerActive,
  setSellerEmail, setSellerRights, stopLead, takeLead,
} from "../src/sales/service.ts";
import { hashToken, looksLikeToken, newToken } from "../src/sales/tokens.ts";

// Règles pures d'abord, puis les cas d'usage sur une vraie base PostgreSQL.

describe("règles du suivi commercial", () => {
  const simon: Actor = { kind: "seller", id: 1, name: "Simon", rights: ["prendre"] };
  const admin: Actor = { kind: "admin" };

  it("le statut suit l'étape sans jamais reculer", () => {
    assert.equal(statusForStage("draft_ready", "injoignable"), "contacted");
    assert.equal(statusForStage("replied", "injoignable"), "replied", "un prospect qui a répondu ne redevient pas « contacté »");
    assert.equal(statusForStage("qualified", "a_contacter"), "qualified");
    assert.equal(statusForStage("contacted", "rdv"), "replied");
    assert.equal(statusForStage("replied", "gagne"), "won");
    assert.equal(statusForStage("replied", "perdu"), "lost");
    assert.equal(statusForStage("do_not_contact", "rdv"), "do_not_contact", "une opposition reste définitive");
  });

  it("on ne prend qu'un prospect libre, intéressant et pas clos", () => {
    assert.equal(takeRefusal({ status: "draft_ready", assigned_to: null }, 1), null);
    assert.match(takeRefusal({ status: "draft_ready", assigned_to: 2 }, 1)!, /Déjà pris/);
    assert.match(takeRefusal({ status: "draft_ready", assigned_to: 1 }, 1)!, /déjà/);
    for (const status of ["new", "discarded", "won", "lost", "do_not_contact"] as const) assert.ok(takeRefusal({ status, assigned_to: null }, 1), status);
  });

  it("un commercial ne travaille et ne voit que ses prospects et les libres", () => {
    assert.ok(canWork(simon, { assigned_to: 1 }));
    assert.ok(!canWork(simon, { assigned_to: 2 }));
    assert.ok(!canWork(simon, { assigned_to: null }));
    assert.ok(canWork(admin, { assigned_to: 2 }));
    assert.ok(canView(simon, { assigned_to: null, status: "qualified" }));
    assert.ok(!canView(simon, { assigned_to: null, status: "discarded" }));
    assert.ok(!canView(simon, { assigned_to: 2, status: "qualified" }));
    assert.ok(may(simon, "prendre") && !may(simon, "envoyer") && may(admin, "devis"));
  });

  it("les jetons sont longs, aléatoires, et seule leur empreinte est stockée", () => {
    const a = newToken();
    assert.ok(looksLikeToken(a));
    assert.notEqual(a, newToken());
    assert.equal(hashToken(a).length, 64);
    assert.ok(!looksLikeToken("court"));
    assert.ok(!looksLikeToken(`${a.slice(0, 31)}/`));
  });
});

describe("cas d'usage du suivi commercial", () => {
  let fresh: Awaited<ReturnType<typeof freshDb>>;
  let db: Db;
  before(async () => {
    fresh = await freshDb();
    db = fresh.db;
  });
  after(async () => fresh.drop());

  let tg = 9000;
  async function seller(name = "Simon", rights: string[] = ["prendre"]) {
    const { app } = makeApp(db);
    const r = await inviteSeller(app, name);
    assert.ok(!("error" in r));
    const linked = await linkTelegram(app, r.token, { id: ++tg, username: name.toLowerCase() });
    assert.ok(linked.ok);
    await setSellerRights(app, r.seller.id, rights);
    return (await app.repo.sellers.byId(r.seller.id))!;
  }

  it("le lien d'invitation lie un compte Telegram une seule fois", async () => {
    const { app, rec } = makeApp(db);
    const r = await inviteSeller(app, "  Paul   Martin ");
    assert.ok(!("error" in r));
    assert.equal(r.seller.name, "Paul Martin");
    assert.equal(r.seller.invite_hash, hashToken(r.token), "le lien n'est pas stocké en clair");
    assert.deepEqual(r.seller.rights, ["prendre"]);

    assert.match((await linkTelegram(app, newToken(), { id: 7001 })).ok ? "" : "refusé", /refusé/);
    const ok = await linkTelegram(app, r.token, { id: 7001, username: "paulm" });
    assert.ok(ok.ok);
    assert.equal(ok.seller.telegram_id, 7001);
    const again = await linkTelegram(app, r.token, { id: 7002 });
    assert.ok(!again.ok, "un lien ne sert qu'une fois");
    assert.equal(rec.texts.length, 0);
  });

  it("refuse le compte de l'admin, un compte déjà lié, un lien expiré ou d'un compte désactivé", async () => {
    const { app } = makeApp(db);
    const a = await inviteSeller(app, "Admin déguisé");
    assert.ok(!("error" in a));
    const asAdmin = await linkTelegram(app, a.token, { id: 4242 });
    assert.ok(!asAdmin.ok && /administrateur/.test(asAdmin.error));

    const s = await seller("Déjà");
    const b = await inviteSeller(app, "Doublon");
    assert.ok(!("error" in b));
    const dup = await linkTelegram(app, b.token, { id: s.telegram_id! });
    assert.ok(!dup.ok && /déjà lié à Déjà/.test(dup.error));

    const c = await inviteSeller(app, "Expiré");
    assert.ok(!("error" in c));
    await app.repo.sellers.resetInvite(c.seller.id, hashToken(c.token), new Date(Date.now() - 1000));
    assert.ok(!(await linkTelegram(app, c.token, { id: 7101 })).ok);

    const d = await inviteSeller(app, "Parti");
    assert.ok(!("error" in d));
    await setSellerActive(app, d.seller.id, false);
    assert.ok(!(await linkTelegram(app, d.token, { id: 7102 })).ok);

    assert.ok("error" in (await inviteSeller(app, "x")));
  });

  it("un nouveau lien délie l'ancien compte Telegram", async () => {
    const { app } = makeApp(db);
    const s = await seller("Téléphone perdu");
    const token = await renewInvite(app, s.id);
    const after = await app.repo.sellers.byId(s.id);
    assert.equal(after!.telegram_id, null);
    assert.ok((await linkTelegram(app, token!, { id: 7200 })).ok);
  });

  it("deux commerciaux qui prennent le même prospect : un seul l'obtient", async () => {
    const { app, rec } = makeApp(db);
    const simon = await seller("Simon A");
    const paul = await seller("Paul A");
    const id = await insertLead(db, { name: "Chalet disputé", status: "draft_ready", score: 90 });
    const [a, b] = await Promise.all([takeLead(app, simon, id), takeLead(app, paul, id)]);
    assert.equal([a, b].filter((r) => r.ok).length, 1);
    const loser = a.ok ? b : a;
    assert.ok(!loser.ok && /Déjà pris/.test(loser.error));
    const lead = await getLead(db, id);
    assert.equal(lead!.stage, "a_contacter");
    assert.match(rec.texts.at(-1)!, /prend <b>Chalet disputé<\/b>/);
  });

  it("sans le droit « prendre », un commercial ne se sert pas ; l'admin peut lui confier", async () => {
    const { app, rec } = makeApp(db);
    const s = await seller("Confié", []);
    const id = await insertLead(db, { name: "Chalet confié", status: "qualified", score: 70 });
    const r = await takeLead(app, s, id);
    assert.ok(!r.ok && /demande à Jérémy/.test(r.error));
    assert.ok((await assignLead(app, id, s.id)).ok);
    assert.equal((await getLead(db, id))!.assigned_to, s.id);
    assert.equal(rec.directs.at(-1)!.to, s.telegram_id, "le commercial est prévenu en privé");
  });

  it("les étapes font avancer le prospect, et seul son commercial peut les changer", async () => {
    const { app, rec } = makeApp(db);
    const simon = await seller("Simon B");
    const paul = await seller("Paul B");
    const id = await insertLead(db, { name: "Hôtel Étape", status: "draft_ready", score: 85 });
    await takeLead(app, simon, id);

    const intrus = await changeStage(app, sellerActor(paul), id, "gagne");
    assert.ok(!intrus.ok, "un autre commercial ne touche pas au prospect");

    assert.ok((await changeStage(app, sellerActor(simon), id, "injoignable")).ok);
    assert.equal((await getLead(db, id))!.status, "contacted");
    assert.ok((await changeStage(app, sellerActor(simon), id, "rdv")).ok);
    assert.equal((await getLead(db, id))!.status, "replied");
    assert.match(rec.texts.at(-1)!, /RDV fixé/, "un rendez-vous est annoncé au groupe");
    assert.ok((await changeStage(app, sellerActor(simon), id, "gagne")).ok);
    const won = await getLead(db, id);
    assert.equal(won!.status, "won");
    assert.equal(won!.stage, "gagne");

    const events = await app.repo.events.forSeller(simon.id, 10);
    assert.ok(events.some((e) => e.message.includes("Signé")), "le journal garde qui a fait quoi");
  });

  it("notes, lâcher, et « ne plus contacter » (opposition et brouillons écartés)", async () => {
    const { app } = makeApp(db);
    const s = await seller("Simon C");
    const id = await insertLead(db, { name: "Gîte Stop", status: "draft_ready", score: 80, email: "stop@gite.example" });
    const draftId = await insertDraft(db, { lead_id: id, subject: "Bonjour", body: "…" });
    await takeLead(app, s, id);

    assert.ok(!(await addNote(app, sellerActor(s), id, "   ")).ok);
    assert.ok((await addNote(app, sellerActor(s), id, "Rappeler jeudi")).ok);
    const notes = await app.repo.events.notes(id, 5);
    assert.equal(notes[0]!.message, "Rappeler jeudi");
    assert.equal(notes[0]!.seller_name, "Simon C");

    assert.ok((await stopLead(app, sellerActor(s), id)).ok);
    const lead = await getLead(db, id);
    assert.equal(lead!.status, "do_not_contact");
    assert.equal(lead!.stage, "perdu");
    assert.ok(await app.repo.optouts.has("stop@gite.example"));
    assert.equal((await app.repo.drafts.byId(draftId))!.status, "rejected");

    const other = await insertLead(db, { name: "Gîte Lâché", status: "qualified", score: 60 });
    await takeLead(app, s, other);
    assert.ok((await releaseLead(app, sellerActor(s), other)).ok);
    const freed = await getLead(db, other);
    assert.equal(freed!.assigned_to, null);
    assert.equal(freed!.stage, null);
  });

  it("désactiver un commercial libère ses prospects en cours, pas ses signés", async () => {
    const { app } = makeApp(db);
    const s = await seller("Simon D");
    const open = await insertLead(db, { name: "En cours D", status: "qualified", score: 60 });
    const won = await insertLead(db, { name: "Signé D", status: "qualified", score: 60 });
    await takeLead(app, s, open);
    await takeLead(app, s, won);
    await changeStage(app, sellerActor(s), won, "gagne");
    assert.equal(await setSellerActive(app, s.id, false), 1);
    assert.equal((await getLead(db, open))!.assigned_to, null);
    assert.equal((await getLead(db, won))!.assigned_to, s.id);
    const r = await takeLead(app, (await app.repo.sellers.byId(s.id))!, open);
    assert.ok(!r.ok && /désactivé/.test(r.error));
  });

  it("le lien de connexion ne sert qu'une fois, et pas pour un compte désactivé", async () => {
    const { app } = makeApp(db);
    const s = await seller("Simon E");
    const url = await loginLink(app, s);
    const token = url.split("/").at(-1)!;
    assert.ok(looksLikeToken(token));
    assert.equal((await consumeLogin(app, token))!.id, s.id);
    assert.equal(await consumeLogin(app, token), null, "une seule fois");

    const first = (await loginLink(app, s)).split("/").at(-1)!;
    const second = (await loginLink(app, s)).split("/").at(-1)!;
    assert.equal(await consumeLogin(app, first), null, "un nouveau lien annule le précédent");
    await setSellerActive(app, s.id, false);
    assert.equal(await consumeLogin(app, second), null);
  });

  it("droits et adresse : seulement des valeurs connues, une adresse par commercial", async () => {
    const { app } = makeApp(db);
    const s = await seller("Simon F");
    await setSellerRights(app, s.id, ["devis", "pirate", "envoyer", "devis"]);
    assert.deepEqual((await app.repo.sellers.byId(s.id))!.rights, ["envoyer", "devis"]);
    assert.ok((await setSellerEmail(app, s.id, " Simon@Exemple.FR ")).ok);
    assert.equal((await app.repo.sellers.byId(s.id))!.email, "simon@exemple.fr");
    const other = await seller("Paul F");
    const dup = await setSellerEmail(app, other.id, "simon@exemple.fr");
    assert.ok(!dup.ok && /Simon F/.test(dup.error));
    assert.ok(!(await setSellerEmail(app, other.id, "pas-une-adresse")).ok);
  });
});
