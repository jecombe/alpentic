import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { draftsOf, freshDb, getDraft, getLead, insertDraft, insertLead, makeApp, research } from "./helpers.ts";
import { eq } from "drizzle-orm";
import { migrate, type Db } from "../src/db/index.ts";
import { makeRepo } from "../src/db/repo.ts";
import { drafts, leads } from "../src/db/schema.ts";
import { toEstablishments, fetchCommune } from "../src/sources/sirene.ts";
import { buildWhere } from "../src/sources/boamp.ts";
import { collectLeads, collectTenders, insertEstablishments } from "../src/jobs/collect.ts";
import { enrichLeads } from "../src/jobs/enrich.ts";
import { triageLeads } from "../src/jobs/triage.ts";
import { sendApprovedDraft, composeBody, OPTOUT_LINE } from "../src/mail/send.ts";
import { sendDigest } from "../src/jobs/digest.ts";
import { handleAlert, handleReply } from "../src/jobs/inbox.ts";

let fresh: Awaited<ReturnType<typeof freshDb>>;
let db: Db;
before(async () => {
  fresh = await freshDb();
  db = fresh.db;
});
after(async () => fresh.drop());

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
    assert.deepEqual(await migrate(db), []);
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
    const { app } = makeApp(db);
    const etab = (siret: string) => ({ siret, name: "Multi", legalName: "SAS MULTI", naf: "56.10A", communeCode: "73296", commune: "Tignes", address: "x", openedOn: null });
    const inserted = await insertEstablishments(app, [etab("11122233300011"), etab("11122233300029")]);
    assert.equal(inserted.length, 1);
    assert.equal((await insertEstablishments(app, [etab("11122233300037")])).length, 0);
  });

  it("insère les prospects sans doublon d'une nuit à l'autre", async () => {
    const { app } = makeApp(db);
    const fake = (async () => json(sirenePage())) as unknown as typeof fetch;
    const first = await collectLeads(app, fake);
    const second = await collectLeads(app, fake);
    assert.equal(first.added, 1);
    assert.equal(second.added, 0);
    const events = await makeRepo(db).events.list("lead.new");
    assert.equal(events.length, 1);
  });
});

describe("appels d'offres", () => {
  it("cible la Savoie et le numérique", () => {
    const w = buildWhere("73", "2026-11-01");
    assert.match(w, /code_departement="73"/);
    assert.match(w, /search\(objet,"site internet"\)/);
    assert.match(w, /descripteur_libelle="Site internet"/);
    assert.match(w, /NOT type_marche="TRAVAUX"/);
    // Mots trop larges : « automate », « comptage automatisé », « application de peinture »…
    assert.doesNotMatch(w, /"automatisation"|"application"|"numérique"/);
  });

  it("ne signale que les avis pertinents, une seule fois", async () => {
    const { app, rec } = makeApp(db, {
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
    // L'avis hors sujet est écarté et n'apparaît plus dans la liste par défaut
    const shown = await app.repo.opportunities.latest(100);
    assert.ok(shown.some((o) => o.external_id === "26-1"));
    assert.ok(!shown.some((o) => o.external_id === "26-2"));
    assert.ok((await app.repo.opportunities.latest(100, { withDismissed: true })).some((o) => o.external_id === "26-2"));
  });

  it("reprend la nuit suivante les avis que l'IA n'a pas pu noter", async () => {
    const avis = { results: [{ idweb: "26-9", objet: "Application mobile", nomacheteur: "Office de tourisme", url_avis: null, datelimitereponse: null, dateparution: "2026-11-28", code_departement: ["73"] }] };
    const fake = (async () => json(avis)) as unknown as typeof fetch;
    const failing = makeApp(db, { answers: [new Error("limite atteinte")] });
    await assert.rejects(collectTenders(failing.app, fake));
    const retry = makeApp(db, { answers: [{ items: [{ id: "26-9", relevance: 70, summary: "Appli de l'office" }] }] });
    const r = await collectTenders(retry.app, fake);
    assert.equal(r.fresh, 0);
    assert.equal(r.notified, 1);
  });
});

describe("étude des prospects", () => {
  const speed = (async () => json({ lighthouseResult: { categories: { performance: { score: 0.31 } } } })) as unknown as typeof fetch;

  it("prépare un brouillon pour un bon prospect avec e-mail", async () => {
    const id = await insertLead(db, { name: "Bon Prospect" });
    const { app, rec } = makeApp(db, { answers: [research()] });
    const stats = await enrichLeads(app, { leadIds: [id], fetchImpl: speed });
    assert.equal(stats.drafts, 1);
    const lead = await getLead(db, id);
    assert.equal(lead!.status, "draft_ready");
    assert.equal(lead!.pagespeed, 31);
    assert.ok((lead!.audit.observations as string[]).some((o) => o.includes("PageSpeed 31")));
    const drafts = await draftsOf(db, id);
    assert.equal(drafts.length, 1);
    assert.deepEqual(rec.aiCalls[0]!.tools, ["WebSearch", "WebFetch"]);
    assert.match(rec.aiCalls[0]!.prompt, /Bon Prospect/);
  });

  it("garde un commerce introuvable en ligne s'il a du potentiel", async () => {
    const id = await insertLead(db);
    const { app } = makeApp(db, { answers: [research({ found: false, score: 55, website: null, email: null })] });
    await enrichLeads(app, { leadIds: [id] });
    const lead = await getLead(db, id);
    assert.equal(lead!.status, "qualified");
  });

  it("écarte un prospect sans intérêt", async () => {
    const id = await insertLead(db);
    const { app } = makeApp(db, { answers: [research({ found: false, score: 10, website: null })] });
    await enrichLeads(app, { leadIds: [id] });
    const lead = await getLead(db, id);
    assert.equal(lead!.status, "discarded");
    assert.equal((await draftsOf(db, id)).length, 0);
  });

  it("ne prépare rien pour une adresse désinscrite", async () => {
    await makeRepo(db).optouts.add("stop@chalet.example");
    const id = await insertLead(db);
    const { app } = makeApp(db, { answers: [research({ email: "STOP@chalet.example", website: null })] });
    await enrichLeads(app, { leadIds: [id] });
    const lead = await getLead(db, id);
    assert.equal(lead!.status, "do_not_contact");
  });

  it("note l'erreur et passe au suivant si l'IA échoue", async () => {
    const a = await insertLead(db, { name: "Échec" });
    const b = await insertLead(db, { name: "Réussite" });
    const { app } = makeApp(db, { answers: [new Error("délai dépassé"), research({ website: null })] });
    const stats = await enrichLeads(app, { leadIds: [a, b] });
    assert.deepEqual([stats.failed, stats.studied], [1, 1]);
    const la = await getLead(db, a);
    assert.match(la!.research_error ?? "", /délai dépassé/);
  });

  it("ignore une URL ou un e-mail inventés et mal formés", async () => {
    const id = await insertLead(db);
    const { app } = makeApp(db, { answers: [research({ website: "javascript:alert(1)", email: "pas un email" })] });
    await enrichLeads(app, { leadIds: [id] });
    const lead = await getLead(db, id);
    assert.equal(lead!.website, null);
    assert.equal(lead!.email, null);
    assert.equal(lead!.status, "qualified");
  });
});

describe("envoi après validation", () => {
  async function readyDraft(email = `c${Math.random().toString(36).slice(2)}@ex.example`) {
    const id = await insertLead(db, { email, status: "draft_ready", score: 80 });
    const draftId = await insertDraft(db, { lead_id: id, subject: "Objet", body: "Corps du message" });
    return { leadId: id, draftId, email };
  }

  it("envoie une seule fois, avec signature et désinscription", async () => {
    const { app, rec } = makeApp(db);
    const { draftId, leadId, email } = await readyDraft();
    const [a, b] = await Promise.all([sendApprovedDraft(app, draftId), sendApprovedDraft(app, draftId)]);
    assert.equal([a, b].filter((r) => r.ok).length, 1, "deux appuis simultanés = un seul envoi");
    assert.equal(rec.mails.length, 1);
    assert.equal(rec.mails[0]!.to, email);
    assert.ok(rec.mails[0]!.text.endsWith(OPTOUT_LINE));
    const lead = await getLead(db, leadId);
    assert.equal(lead!.status, "contacted");
  });

  it("refuse d'écrire à quelqu'un qui a dit stop", async () => {
    const { app, rec } = makeApp(db);
    const { draftId, email } = await readyDraft();
    await makeRepo(db).optouts.add(email);
    const r = await sendApprovedDraft(app, draftId);
    assert.equal(r.ok, false);
    assert.equal(rec.mails.length, 0);
  });

  it("respecte la limite d'envois par jour", async () => {
    const { app } = makeApp(db, { config: { MAIL_DAILY_CAP: "0" } });
    const { draftId } = await readyDraft();
    const r = await sendApprovedDraft(app, draftId);
    assert.equal(r.ok, false);
    assert.match((r as { reason: string }).reason, /Limite/);
  });

  it("remet le brouillon en attente si le serveur mail échoue", async () => {
    const { app } = makeApp(db, { mailFails: true });
    const { draftId } = await readyDraft();
    const r = await sendApprovedDraft(app, draftId);
    assert.equal(r.ok, false);
    const d = await getDraft(db, draftId);
    assert.equal(d!.status, "pending");
    assert.match(d!.error ?? "", /SMTP/);
  });

  it("retire la signature ajoutée par l'IA pour ne pas signer deux fois", async () => {
    const { stripSignature } = await import("../src/text.ts");
    assert.equal(stripSignature("Bonjour,\n\nUne idée.\n\nJérémy – Alpentic"), "Bonjour,\n\nUne idée.");
    assert.equal(stripSignature("Bonjour,\n\nCordialement,\n\nJeremy\nAlpentic"), "Bonjour,\n\nCordialement,");
    assert.equal(stripSignature("Bonjour,\n\nJérémy a vu votre site et vous propose une idée concrète pour vos réservations en ligne cet hiver."), "Bonjour,\n\nJérémy a vu votre site et vous propose une idée concrète pour vos réservations en ligne cet hiver.");
  });

  it("compose le message dans l'ordre : corps, signature, désinscription", () => {
    assert.equal(composeBody(" Bonjour ", "Jérémy"), `Bonjour\n\nJérémy\n\n${OPTOUT_LINE}`);
  });
});

describe("résumé du matin et relances", () => {
  it("envoie le résumé puis les cartes, et prépare les relances dues", async () => {
    const leadId = await insertLead(db, { email: "relance@ex.example", status: "contacted", score: 70 });
    await insertDraft(db, { lead_id: leadId, kind: "first", subject: "Objet", body: "Corps", status: "sent", sent_at: new Date(Date.now() - 8 * 864e5) });
    const { app, rec } = makeApp(db, { answers: [{ subject: "Re: Objet", body: "Je me permets de revenir vers vous." }] });
    const r = await sendDigest(app);
    assert.equal(r.followups, 1);
    assert.match(rec.texts[0]!, /Bonjour Jérémy/);
    assert.ok(rec.cards.length >= 1);
    const followups = await draftsOf(db, leadId, eq(drafts.kind, "followup"));
    assert.equal(followups.length, 1);
    // Le lendemain, pas de seconde relance pour le même prospect
    const again = await sendDigest(makeApp(db).app);
    assert.equal(again.followups, 0);
  });
});

describe("boîte mail", () => {
  it("une réponse « stop » désinscrit et annule les brouillons", async () => {
    const leadId = await insertLead(db, { email: "patron@hotel.example", status: "contacted" });
    await insertDraft(db, { lead_id: leadId, kind: "followup", subject: "Re", body: "x" });
    const { app, rec } = makeApp(db, { answers: [{ category: "optout", summary: "Ne souhaite pas être recontacté" }] });
    assert.equal(await handleReply(app, { uid: 1, from: "Patron@Hotel.example", subject: "Re: Objet", text: "stop" }), true);
    const lead = await getLead(db, leadId);
    assert.equal(lead!.status, "do_not_contact");
    assert.equal(await makeRepo(db).optouts.has("patron@hotel.example"), true);
    assert.equal((await draftsOf(db, leadId, eq(drafts.status, "pending"))).length, 0);
    assert.match(rec.texts[0]!, /ne plus être contacté/);
  });

  it("une réponse intéressée te prévient", async () => {
    const leadId = await insertLead(db, { email: "chef@resto.example", status: "contacted" });
    const { app, rec } = makeApp(db, { answers: [{ category: "interested", summary: "Veut un appel jeudi" }] });
    await handleReply(app, { uid: 2, from: "chef@resto.example", subject: "Re", text: "Oui, appelez-moi jeudi" });
    const lead = await getLead(db, leadId);
    assert.equal(lead!.status, "replied");
    assert.match(rec.texts[0]!, /🔥/);
  });

  it("un e-mail d'un inconnu est ignoré", async () => {
    const { app, rec } = makeApp(db);
    assert.equal(await handleReply(app, { uid: 3, from: "newsletter@x.example", subject: "Promo", text: "…" }), false);
    assert.equal(rec.aiCalls.length, 0);
  });

  it("les alertes de plateformes deviennent des opportunités", async () => {
    const { app, rec } = makeApp(db, {
      answers: [{ items: [{ title: "Site pour gîte à Aime", url: "https://codeur.example/p/1", relevance: 90, summary: "Site vitrine, budget 1 000 €" }] }],
    });
    assert.equal(await handleAlert(app, { uid: 9, from: "alertes@codeur.example", subject: "Nouveaux projets", text: "…" }), 1);
    assert.equal(rec.opportunities.length, 1);
  });
});

describe("tri avant l'analyse", () => {
  it("note par lots avec le modèle léger, écarte les sociétés sans intérêt", async () => {
    await db.update(leads).set({ status: "discarded" }).where(eq(leads.status, "new"));
    const resto = await insertLead(db, { name: "Le Bivouac", opened_on: "2026-11-20" });
    const sci = await insertLead(db, { name: "SCI Les Mélèzes", legal_name: "SCI LES MELEZES", naf: "68.32A", opened_on: "2026-11-21" });
    const { app, rec } = makeApp(db, {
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
    const s1 = await getLead(db, resto);
    const s2 = await getLead(db, sci);
    assert.deepEqual([s1!.status, s1!.triage], ["new", 80]);
    assert.equal(s2!.status, "discarded");
    assert.match(s2!.audit.discard_reason ?? "", /Écarté au tri : société civile/);
    // Une seconde passe ne renote pas les mêmes sociétés
    const again = await triageLeads(makeApp(db).app);
    assert.equal(again.triaged, 0);
  });

  it("l'analyse commence par les mieux notés au tri", async () => {
    await db.update(leads).set({ status: "discarded" }).where(eq(leads.status, "new"));
    const low = await insertLead(db, { name: "Moyen", opened_on: "2026-11-30" });
    const high = await insertLead(db, { name: "Excellent", opened_on: "2025-01-01" });
    await db.update(leads).set({ triage: 50, triaged_at: new Date() }).where(eq(leads.id, low));
    await db.update(leads).set({ triage: 95, triaged_at: new Date() }).where(eq(leads.id, high));
    const { app, rec } = makeApp(db, { answers: [research({ website: null })] });
    await enrichLeads(app, { limit: 1 });
    assert.match(rec.aiCalls[0]!.prompt, /Excellent/);
  });

  it("un lot en échec n'empêche pas les suivants et reste à trier", async () => {
    await db.update(leads).set({ status: "discarded" }).where(eq(leads.status, "new"));
    const id = await insertLead(db, { name: "En attente" });
    const { app } = makeApp(db, { answers: [new Error("délai dépassé")] });
    const stats = await triageLeads(app);
    assert.equal(stats.triageFailed, 1);
    const row = await getLead(db, id);
    assert.deepEqual([row!.triaged_at, row!.status], [null, "new"]);
  });
});

describe("besoin du prospect (site, automatisation)", () => {
  it("se déduit de l'offre conseillée, et l'assistant « sur le site » n'est pas un besoin de site", async () => {
    const { needsFromOffer, badgeLine, needsLabel } = await import("../src/needs.ts");
    assert.deepEqual(needsFromOffer("Site vitrine (1 290 €)"), ["site"]);
    assert.deepEqual(needsFromOffer("Automatisation : formulaire, devis (490 €+ par workflow)"), ["automation"]);
    assert.deepEqual(needsFromOffer("Assistant sur le site, en français et en anglais (790 €+)"), ["automation"]);
    assert.deepEqual(needsFromOffer("Référent technique (90 €/h)"), []);
    assert.equal(needsLabel(["automation", "site", "site"]), "🌐 Site + ⚙️ Automatisation");
    assert.equal(badgeLine({ score: 62, needs: [] }), "👍 Intéressant");
    assert.equal(badgeLine({ score: null, needs: [] }), "");
  });

  it("est enregistré à l'étude : ce que dit l'IA, l'offre, et « site » quand aucun site n'est trouvé", async () => {
    const id = await insertLead(db);
    const { app } = makeApp(db, { answers: [research({ needs: ["automation"], offer: "Automatisation : relances (490 €+)", website: null })] });
    await enrichLeads(app, { leadIds: [id] });
    assert.deepEqual((await getLead(db, id))!.needs, ["site", "automation"]);
  });

  it("filtre la liste des prospects", async () => {
    const repo = makeRepo(db);
    const both = await insertLead(db, { name: "Filtre les deux", status: "qualified", needs: ["site", "automation"] });
    const auto = await insertLead(db, { name: "Filtre auto", status: "qualified", needs: ["automation"] });
    const ids = async (need: "site" | "automation" | "both") => (await repo.leads.search({ need, q: "Filtre", limit: 50, offset: 0 })).map((l) => l.id);
    assert.deepEqual(await ids("both"), [both]);
    assert.deepEqual((await ids("automation")).sort(), [both, auto].sort());
    assert.deepEqual(await ids("site"), [both]);
  });

  it("le résumé du matin compte les besoins des prospects retenus", async () => {
    await insertLead(db, { name: "Retenu cette nuit", status: "qualified", score: 80, needs: ["site", "automation"], researched_at: new Date() });
    const { app, rec } = makeApp(db, { answers: [] });
    await sendDigest(app);
    assert.match(rec.texts[0]!, /Retenus cette nuit<\/b> · 🔥/);
    assert.match(rec.texts[0]!, /🌐⚙️ \d+ les deux/);
  });
});

describe("version anglaise", () => {
  const html = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  // Le site a une page /en (sélecteur en JavaScript, invisible pour l'IA), PageSpeed répond à part
  const siteWithEnglish = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes("pagespeedonline")) return json({ lighthouseResult: { categories: { performance: { score: 0.9 } } } });
    if (url.endsWith("/en")) return html('<html lang="en"><body>Welcome</body></html>');
    return html('<html lang="fr"><body>Bienvenue</body></html>');
  }) as unknown as typeof fetch;

  it("repère une version anglaise dans le code de la page", async () => {
    const { htmlHasEnglish } = await import("../src/sources/languages.ts");
    assert.ok(htmlHasEnglish('<link rel="alternate" hreflang="en" href="https://x.example/en/">'));
    assert.ok(htmlHasEnglish('{"locales":["en","fr"]}'));
    assert.ok(htmlHasEnglish('<a href="/en/">EN</a>'));
    assert.ok(!htmlHasEnglish('<html lang="fr"><a href="/entreprise">Entreprise</a></html>'));
  });

  it("n'envoie pas un brouillon qui reproche l'absence d'anglais si le site en a une", async () => {
    const id = await insertLead(db, { name: "Open" });
    const { app } = makeApp(db, { answers: [research()] });
    await enrichLeads(app, { leadIds: [id], fetchImpl: siteWithEnglish });
    const lead = await getLead(db, id);
    assert.equal(lead!.status, "qualified");
    assert.equal((await draftsOf(db, id)).length, 0);
    const obs = lead!.audit.observations as string[];
    assert.ok(!obs.includes("Site uniquement en français"));
    assert.ok(obs.includes("Le site a une version anglaise (vérifié)"));
  });

  it("garde un brouillon sans rapport avec l'anglais", async () => {
    const id = await insertLead(db);
    const { app } = makeApp(db, {
      answers: [research({ angle: "Pas de réservation en ligne.", subject: "Réserver en ligne", body: "Bonjour, on ne peut pas réserver en ligne sur votre site…" })],
    });
    await enrichLeads(app, { leadIds: [id], fetchImpl: siteWithEnglish });
    assert.equal((await getLead(db, id))!.status, "draft_ready");
  });
});

describe("limite de l'abonnement Claude", () => {
  const LIMIT = "Claude a renvoyé une erreur (success) : You've hit your 5-hour limit · resets 3:30am (Europe/Paris)";

  it("lit l'heure de reprise", async () => {
    const { resetTime, isLimitError } = await import("../src/jobs/limit.ts");
    assert.equal(resetTime(LIMIT), "3h30");
    assert.equal(resetTime("resets 10pm (Europe/Paris)"), "22h");
    assert.equal(resetTime("resets 12:15am"), "0h15");
    assert.equal(resetTime("pas d'heure"), null);
    assert.ok(isLimitError(LIMIT));
    assert.ok(!isLimitError("Claude n'a pas répondu en 240 s"));
  });

  it("met en pause et prévient, sans lancer l'étude si le tri bute déjà sur la limite", async () => {
    const { makeRunner } = await import("../src/jobs/runner.ts");
    await insertLead(db, { name: "En attente de tri" });
    const { app, rec } = makeApp(db, { answers: [new Error(LIMIT)] });
    await makeRepo(db).settings.set("paused", false);
    const stats = await makeRunner(app)("enrich");
    assert.match(String(stats.limit), /5-hour limit/);
    assert.equal(rec.aiCalls.length, 1, "pas d'étude après un tri bloqué");
    assert.equal(await app.repo.settings.get("paused", false), true);
    assert.equal(rec.texts.length, 1);
    assert.match(rec.texts[0]!, /Limite de l'abonnement Claude atteinte/);
    assert.match(rec.texts[0]!, /3h30/);
    assert.match(rec.texts[0]!, /\/reprendre, puis \/etudier/);

    // Déjà en pause : pas de second message
    const again = makeApp(db, { answers: [new Error(LIMIT)] });
    await makeRunner(again.app)("enrich");
    assert.equal(again.rec.texts.length, 0);
    await makeRepo(db).settings.set("paused", false);
  });

  it("une autre erreur ne met pas en pause", async () => {
    const { makeRunner } = await import("../src/jobs/runner.ts");
    await insertLead(db, { name: "Autre erreur" });
    const { app, rec } = makeApp(db, { answers: [new Error("délai dépassé"), new Error("délai dépassé")] });
    await makeRunner(app)("enrich");
    assert.equal(await app.repo.settings.get("paused", false), false);
    assert.equal(rec.texts.length, 0);
  });
});
