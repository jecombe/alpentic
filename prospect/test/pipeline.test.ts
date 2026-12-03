import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { freshDb, insertLead, makeApp, research } from "./helpers.ts";
import { migrate, type Sql } from "../src/db/index.ts";
import { toEstablishments, fetchCommune } from "../src/sources/sirene.ts";
import { buildWhere } from "../src/sources/boamp.ts";
import { collectLeads, collectTenders, insertEstablishments } from "../src/jobs/collect.ts";
import { enrichLeads } from "../src/jobs/enrich.ts";
import { triageLeads } from "../src/jobs/triage.ts";
import { sendApprovedDraft, composeBody, OPTOUT_LINE } from "../src/mail/send.ts";
import { sendDigest } from "../src/jobs/digest.ts";
import { handleAlert, handleReply } from "../src/jobs/inbox.ts";

let db: Awaited<ReturnType<typeof freshDb>>;
let sql: Sql;
before(async () => {
  db = await freshDb();
  sql = db.sql;
});
after(async () => db.drop());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Une page de l'annuaire, au format réel de l'API
const sirenePage = (total_pages = 1) => ({
  total_pages,
  results: [
    {
      nom_complet: "SAS LE CAIRN",
      nombre_etablissements_ouverts: 2,
      matching_etablissements: [
        { siret: "95369112800029", adresse: "PLACE DU SOLEIL 73320 TIGNES", libelle_commune: "TIGNES", commune: "73296", date_creation: "2023-07-27", activite_principale: "56.10A", liste_enseignes: ["LE CAIRN 1600"], nom_commercial: "LE CAIRN 1600", etat_administratif: "A" },
        { siret: "95369112800011", adresse: "AILLEURS", libelle_commune: "LYON", commune: "69123", date_creation: "2023-07-27", activite_principale: "56.10A", liste_enseignes: null, nom_commercial: null, etat_administratif: "A" },
        { siret: "95369112800037", adresse: "FERME", libelle_commune: "TIGNES", commune: "73296", date_creation: "2020-01-01", activite_principale: "56.10A", liste_enseignes: null, nom_commercial: null, etat_administratif: "F" },
      ],
    },
    {
      nom_complet: "GRANDE CHAINE NATIONALE",
      nombre_etablissements_ouverts: 270,
      matching_etablissements: [
        { siret: "31116059200999", adresse: "TIGNES", libelle_commune: "TIGNES", commune: "73296", date_creation: "2010-01-01", activite_principale: "56.10A", liste_enseignes: null, nom_commercial: null, etat_administratif: "A" },
      ],
    },
  ],
});

describe("base de données", () => {
  it("rejouer les migrations ne fait rien", async () => {
    assert.deepEqual(await migrate(sql), []);
  });
});

describe("annuaire des entreprises", () => {
  it("garde les établissements locaux ouverts et écarte les chaînes", () => {
    const list = toEstablishments(sirenePage() as never, new Set(["73296"]), new Set(["56.10A"]));
    assert.equal(list.length, 1);
    assert.equal(list[0]!.name, "Le Cairn 1600");
    assert.equal(list[0]!.commune, "Tignes");
    const val = toEstablishments({ total_pages: 1, results: [{ ...sirenePage().results[0]!, matching_etablissements: [{ ...sirenePage().results[0]!.matching_etablissements[0]!, commune: "73304", libelle_commune: "VAL D ISERE" }] }] } as never, new Set(["73304"]), new Set(["56.10A"]));
    assert.equal(val[0]!.commune, "Val-d'Isère", "nom officiel, pas la graphie de l'annuaire");
    assert.equal(list[0]!.legalName, "SAS LE CAIRN");
  });

  it("parcourt toutes les pages", async () => {
    const urls: string[] = [];
    const fake = (async (u: URL) => {
      urls.push(String(u));
      return json(sirenePage(2));
    }) as unknown as typeof fetch;
    await fetchCommune("73296", ["56.10A"], { fetchImpl: fake });
    assert.equal(urls.length, 2);
    assert.match(urls[1]!, /page=2/);
    assert.match(urls[0]!, /activite_principale=56\.10A/);
  });

  it("une société avec plusieurs établissements ne donne qu'un prospect", async () => {
    const { app } = makeApp(sql);
    const etab = (siret: string) => ({ siret, name: "Multi", legalName: "SAS MULTI", naf: "56.10A", communeCode: "73296", commune: "Tignes", address: "x", openedOn: null });
    const inserted = await insertEstablishments(app, [etab("11122233300011"), etab("11122233300029")]);
    assert.equal(inserted.length, 1);
    assert.equal((await insertEstablishments(app, [etab("11122233300037")])).length, 0);
  });

  it("insère les prospects sans doublon d'une nuit à l'autre", async () => {
    const { app } = makeApp(sql);
    const fake = (async () => json(sirenePage())) as unknown as typeof fetch;
    const first = await collectLeads(app, fake);
    const second = await collectLeads(app, fake);
    assert.equal(first.added, 1);
    assert.equal(second.added, 0);
    const events = await sql`SELECT * FROM events WHERE kind = 'lead.new'`;
    assert.equal(events.length, 1);
  });
});

describe("appels d'offres", () => {
  it("cible la Savoie et le numérique", () => {
    const w = buildWhere("73", "2026-11-01");
    assert.match(w, /code_departement="73"/);
    assert.match(w, /search\(objet,"site internet"\)/);
  });

  it("ne signale que les avis pertinents, une seule fois", async () => {
    const { app, rec } = makeApp(sql, {
      answers: [{ items: [{ id: "26-1", relevance: 85, summary: "Refonte du site de la mairie" }, { id: "26-2", relevance: 10, summary: "Travaux" }] }],
    });
    const fake = (async () =>
      json({
        results: [
          { idweb: "26-1", objet: "Refonte du site internet", nomacheteur: "Mairie de Séez", url_avis: "https://boamp.fr/a", datelimitereponse: "2026-12-20T12:00:00+00:00", dateparution: "2026-11-28", code_departement: ["73"] },
          { idweb: "26-2", objet: "Travaux de voirie numérique", nomacheteur: "Commune", url_avis: null, datelimitereponse: null, dateparution: "2026-11-27", code_departement: ["73"] },
        ],
      })) as unknown as typeof fetch;
    const r1 = await collectTenders(app, fake);
    assert.deepEqual([r1.fresh, r1.notified], [2, 1]);
    assert.equal(rec.opportunities.length, 1);
    const r2 = await collectTenders(app, fake);
    assert.equal(r2.fresh, 0);
    assert.equal(rec.aiCalls.length, 1, "pas de second appel à l'IA pour des avis déjà vus");
  });

  it("reprend la nuit suivante les avis que l'IA n'a pas pu noter", async () => {
    const avis = { results: [{ idweb: "26-9", objet: "Application mobile", nomacheteur: "Office de tourisme", url_avis: null, datelimitereponse: null, dateparution: "2026-11-28", code_departement: ["73"] }] };
    const fake = (async () => json(avis)) as unknown as typeof fetch;
    const failing = makeApp(sql, { answers: [new Error("limite atteinte")] });
    await assert.rejects(collectTenders(failing.app, fake));
    const retry = makeApp(sql, { answers: [{ items: [{ id: "26-9", relevance: 70, summary: "Appli de l'office" }] }] });
    const r = await collectTenders(retry.app, fake);
    assert.equal(r.fresh, 0);
    assert.equal(r.notified, 1);
  });
});

describe("étude des prospects", () => {
  const speed = (async () => json({ lighthouseResult: { categories: { performance: { score: 0.31 } } } })) as unknown as typeof fetch;

  it("prépare un brouillon pour un bon prospect avec e-mail", async () => {
    const id = await insertLead(sql, { name: "Bon Prospect" });
    const { app, rec } = makeApp(sql, { answers: [research()] });
    const stats = await enrichLeads(app, { leadIds: [id], fetchImpl: speed });
    assert.equal(stats.drafts, 1);
    const [lead] = await sql`SELECT * FROM leads WHERE id = ${id}`;
    assert.equal(lead!.status, "draft_ready");
    assert.equal(lead!.pagespeed, 31);
    assert.ok((lead!.audit.observations as string[]).some((o) => o.includes("PageSpeed 31")));
    const drafts = await sql`SELECT * FROM drafts WHERE lead_id = ${id}`;
    assert.equal(drafts.length, 1);
    assert.deepEqual(rec.aiCalls[0]!.tools, ["WebSearch", "WebFetch"]);
    assert.match(rec.aiCalls[0]!.prompt, /Bon Prospect/);
  });

  it("garde un commerce introuvable en ligne s'il a du potentiel", async () => {
    const id = await insertLead(sql);
    const { app } = makeApp(sql, { answers: [research({ found: false, score: 55, website: null, email: null })] });
    await enrichLeads(app, { leadIds: [id] });
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${id}`;
    assert.equal(lead!.status, "qualified");
  });

  it("écarte un prospect sans intérêt", async () => {
    const id = await insertLead(sql);
    const { app } = makeApp(sql, { answers: [research({ found: false, score: 10, website: null })] });
    await enrichLeads(app, { leadIds: [id] });
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${id}`;
    assert.equal(lead!.status, "discarded");
    assert.equal((await sql`SELECT 1 FROM drafts WHERE lead_id = ${id}`).length, 0);
  });

  it("ne prépare rien pour une adresse désinscrite", async () => {
    await sql`INSERT INTO optouts (email) VALUES ('stop@chalet.example')`;
    const id = await insertLead(sql);
    const { app } = makeApp(sql, { answers: [research({ email: "STOP@chalet.example", website: null })] });
    await enrichLeads(app, { leadIds: [id] });
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${id}`;
    assert.equal(lead!.status, "do_not_contact");
  });

  it("note l'erreur et passe au suivant si l'IA échoue", async () => {
    const a = await insertLead(sql, { name: "Échec" });
    const b = await insertLead(sql, { name: "Réussite" });
    const { app } = makeApp(sql, { answers: [new Error("délai dépassé"), research({ website: null })] });
    const stats = await enrichLeads(app, { leadIds: [a, b] });
    assert.deepEqual([stats.failed, stats.studied], [1, 1]);
    const [la] = await sql`SELECT research_error FROM leads WHERE id = ${a}`;
    assert.match(la!.research_error, /délai dépassé/);
  });

  it("ignore une URL ou un e-mail inventés et mal formés", async () => {
    const id = await insertLead(sql);
    const { app } = makeApp(sql, { answers: [research({ website: "javascript:alert(1)", email: "pas un email" })] });
    await enrichLeads(app, { leadIds: [id] });
    const [lead] = await sql`SELECT website, email, status FROM leads WHERE id = ${id}`;
    assert.equal(lead!.website, null);
    assert.equal(lead!.email, null);
    assert.equal(lead!.status, "qualified");
  });
});

describe("envoi après validation", () => {
  async function readyDraft(email = `c${Math.random().toString(36).slice(2)}@ex.example`) {
    const id = await insertLead(sql, { email, status: "draft_ready", score: 80 });
    const [d] = await sql<{ id: number }[]>`INSERT INTO drafts (lead_id, subject, body) VALUES (${id}, 'Objet', 'Corps du message') RETURNING id`;
    return { leadId: id, draftId: d!.id, email };
  }

  it("envoie une seule fois, avec signature et désinscription", async () => {
    const { app, rec } = makeApp(sql);
    const { draftId, leadId, email } = await readyDraft();
    const [a, b] = await Promise.all([sendApprovedDraft(app, draftId), sendApprovedDraft(app, draftId)]);
    assert.equal([a, b].filter((r) => r.ok).length, 1, "deux appuis simultanés = un seul envoi");
    assert.equal(rec.mails.length, 1);
    assert.equal(rec.mails[0]!.to, email);
    assert.ok(rec.mails[0]!.text.endsWith(OPTOUT_LINE));
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${leadId}`;
    assert.equal(lead!.status, "contacted");
  });

  it("refuse d'écrire à quelqu'un qui a dit stop", async () => {
    const { app, rec } = makeApp(sql);
    const { draftId, email } = await readyDraft();
    await sql`INSERT INTO optouts (email) VALUES (${email})`;
    const r = await sendApprovedDraft(app, draftId);
    assert.equal(r.ok, false);
    assert.equal(rec.mails.length, 0);
  });

  it("respecte la limite d'envois par jour", async () => {
    const { app } = makeApp(sql, { config: { MAIL_DAILY_CAP: "0" } });
    const { draftId } = await readyDraft();
    const r = await sendApprovedDraft(app, draftId);
    assert.equal(r.ok, false);
    assert.match((r as { reason: string }).reason, /Limite/);
  });

  it("remet le brouillon en attente si le serveur mail échoue", async () => {
    const { app } = makeApp(sql, { mailFails: true });
    const { draftId } = await readyDraft();
    const r = await sendApprovedDraft(app, draftId);
    assert.equal(r.ok, false);
    const [d] = await sql`SELECT status, error FROM drafts WHERE id = ${draftId}`;
    assert.equal(d!.status, "pending");
    assert.match(d!.error, /SMTP/);
  });

  it("compose le message dans l'ordre : corps, signature, désinscription", () => {
    assert.equal(composeBody(" Bonjour ", "Jérémy"), `Bonjour\n\nJérémy\n\n${OPTOUT_LINE}`);
  });
});

describe("résumé du matin et relances", () => {
  it("envoie le résumé puis les cartes, et prépare les relances dues", async () => {
    const leadId = await insertLead(sql, { email: "relance@ex.example", status: "contacted", score: 70 });
    await sql`INSERT INTO drafts (lead_id, kind, subject, body, status, sent_at) VALUES (${leadId}, 'first', 'Objet', 'Corps', 'sent', now() - interval '8 days')`;
    const { app, rec } = makeApp(sql, { answers: [{ subject: "Re: Objet", body: "Je me permets de revenir vers vous." }] });
    const r = await sendDigest(app);
    assert.equal(r.followups, 1);
    assert.match(rec.texts[0]!, /Bonjour Jérémy/);
    assert.ok(rec.cards.length >= 1);
    const followups = await sql`SELECT * FROM drafts WHERE lead_id = ${leadId} AND kind = 'followup'`;
    assert.equal(followups.length, 1);
    // Le lendemain, pas de seconde relance pour le même prospect
    const again = await sendDigest(makeApp(sql).app);
    assert.equal(again.followups, 0);
  });
});

describe("boîte mail", () => {
  it("une réponse « stop » désinscrit et annule les brouillons", async () => {
    const leadId = await insertLead(sql, { email: "patron@hotel.example", status: "contacted" });
    await sql`INSERT INTO drafts (lead_id, kind, subject, body) VALUES (${leadId}, 'followup', 'Re', 'x')`;
    const { app, rec } = makeApp(sql, { answers: [{ category: "optout", summary: "Ne souhaite pas être recontacté" }] });
    assert.equal(await handleReply(app, { uid: 1, from: "Patron@Hotel.example", subject: "Re: Objet", text: "stop" }), true);
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${leadId}`;
    assert.equal(lead!.status, "do_not_contact");
    assert.equal((await sql`SELECT 1 FROM optouts WHERE email = 'patron@hotel.example'`).length, 1);
    assert.equal((await sql`SELECT 1 FROM drafts WHERE lead_id = ${leadId} AND status = 'pending'`).length, 0);
    assert.match(rec.texts[0]!, /ne plus être contacté/);
  });

  it("une réponse intéressée te prévient", async () => {
    const leadId = await insertLead(sql, { email: "chef@resto.example", status: "contacted" });
    const { app, rec } = makeApp(sql, { answers: [{ category: "interested", summary: "Veut un appel jeudi" }] });
    await handleReply(app, { uid: 2, from: "chef@resto.example", subject: "Re", text: "Oui, appelez-moi jeudi" });
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${leadId}`;
    assert.equal(lead!.status, "replied");
    assert.match(rec.texts[0]!, /🔥/);
  });

  it("un e-mail d'un inconnu est ignoré", async () => {
    const { app, rec } = makeApp(sql);
    assert.equal(await handleReply(app, { uid: 3, from: "newsletter@x.example", subject: "Promo", text: "…" }), false);
    assert.equal(rec.aiCalls.length, 0);
  });

  it("les alertes de plateformes deviennent des opportunités", async () => {
    const { app, rec } = makeApp(sql, {
      answers: [{ items: [{ title: "Site pour gîte à Aime", url: "https://codeur.example/p/1", relevance: 90, summary: "Site vitrine, budget 1 000 €" }] }],
    });
    assert.equal(await handleAlert(app, { uid: 9, from: "alertes@codeur.example", subject: "Nouveaux projets", text: "…" }), 1);
    assert.equal(rec.opportunities.length, 1);
  });
});

describe("tri avant l'analyse", () => {
  it("note par lots avec le modèle léger, écarte les sociétés sans intérêt", async () => {
    await sql`UPDATE leads SET status = 'discarded' WHERE status = 'new'`;
    const resto = await insertLead(sql, { name: "Le Bivouac", opened_on: "2026-11-20" });
    const sci = await insertLead(sql, { name: "SCI Les Mélèzes", legal_name: "SCI LES MELEZES", naf: "68.32A", opened_on: "2026-11-21" });
    const { app, rec } = makeApp(sql, {
      answers: [{ items: [
        { id: resto, score: 80, reason: "restaurant récent" },
        { id: sci, score: 5, reason: "société civile immobilière" },
        { id: 999999, score: 99, reason: "id inventé" },
      ] }],
    });
    const stats = await triageLeads(app);
    assert.deepEqual(stats, { triaged: 2, kept: 1, dropped: 1, triageFailed: 0 });
    assert.equal(rec.aiCalls[0]!.model, "haiku");
    assert.equal(rec.aiCalls[0]!.tools, undefined, "pas de recherche web au tri");
    assert.match(rec.aiCalls[0]!.prompt, /SCI LES MELEZES/);
    const [s1] = await sql`SELECT status, triage FROM leads WHERE id = ${resto}`;
    const [s2] = await sql`SELECT status, audit FROM leads WHERE id = ${sci}`;
    assert.deepEqual([s1!.status, s1!.triage], ["new", 80]);
    assert.equal(s2!.status, "discarded");
    assert.match(s2!.audit.discard_reason, /Écarté au tri : société civile/);
    // Une seconde passe ne renote pas les mêmes sociétés
    const again = await triageLeads(makeApp(sql).app);
    assert.equal(again.triaged, 0);
  });

  it("l'analyse commence par les mieux notés au tri", async () => {
    await sql`UPDATE leads SET status = 'discarded' WHERE status = 'new'`;
    const low = await insertLead(sql, { name: "Moyen", opened_on: "2026-11-30" });
    const high = await insertLead(sql, { name: "Excellent", opened_on: "2025-01-01" });
    await sql`UPDATE leads SET triage = 50, triaged_at = now() WHERE id = ${low}`;
    await sql`UPDATE leads SET triage = 95, triaged_at = now() WHERE id = ${high}`;
    const { app, rec } = makeApp(sql, { answers: [research({ website: null })] });
    await enrichLeads(app, { limit: 1 });
    assert.match(rec.aiCalls[0]!.prompt, /Excellent/);
  });

  it("un lot en échec n'empêche pas les suivants et reste à trier", async () => {
    await sql`UPDATE leads SET status = 'discarded' WHERE status = 'new'`;
    const id = await insertLead(sql, { name: "En attente" });
    const { app } = makeApp(sql, { answers: [new Error("délai dépassé")] });
    const stats = await triageLeads(app);
    assert.equal(stats.triageFailed, 1);
    const [row] = await sql`SELECT triaged_at, status FROM leads WHERE id = ${id}`;
    assert.deepEqual([row!.triaged_at, row!.status], [null, "new"]);
  });
});
