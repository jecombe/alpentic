import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Update } from "grammy/types";
import { freshDb, getDraft, getLead, insertDraft, insertLead, makeApp } from "./helpers.ts";
import type { Db } from "../src/db/index.ts";
import { makeRepo } from "../src/db/repo.ts";
import { createBot, type JobName } from "../src/bot/index.ts";
import { parseUsers } from "../src/bot/access.ts";
import { inviteSeller, setSellerActive, setSellerRights } from "../src/sales/service.ts";

// On fait tourner le vrai bot grammY, mais ses appels à l'API Telegram sont interceptés.

let fresh: Awaited<ReturnType<typeof freshDb>>;
let db: Db;
before(async () => {
  fresh = await freshDb();
  db = fresh.db;
});
after(async () => fresh.drop());

const ME = 4242;
type Call = { method: string; payload: Record<string, unknown> };

function harness(answers: unknown[] = [], config?: Record<string, string>) {
  const { app, rec } = makeApp(db, { answers, config });
  const calls: Call[] = [];
  const jobs: JobName[] = [];
  const { bot, notifier } = createBot(app, async (name) => (jobs.push(name), { added: 3 }), {
    botInfo: { id: 1, is_bot: true, first_name: "Alpentic", username: "alpentic_bot", can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false } as never,
  });
  let messageId = 100;
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const result = method === "sendMessage" ? { message_id: ++messageId, date: 0, chat: { id: ME, type: "private" }, text: "" } : true;
    return { ok: true, result } as never;
  });
  app.notify = notifier;
  let updateId = 0;
  const text = (t: string, chat = ME, from = chat) =>
    bot.handleUpdate({
      update_id: ++updateId,
      message: { message_id: ++updateId, date: 0, chat: { id: chat, type: "private", first_name: "J" }, from: { id: from, is_bot: false, first_name: "J" }, text: t, ...(t.startsWith("/") ? { entities: [{ type: "bot_command", offset: 0, length: t.split(" ")[0]!.length }] } : {}) },
    } as Update);
  const press = (data: string, chat = ME, from = chat) =>
    bot.handleUpdate({
      update_id: ++updateId,
      callback_query: { id: String(updateId), chat_instance: "x", data, from: { id: from, is_bot: false, first_name: "J" }, message: { message_id: 101, date: 0, chat: { id: chat, type: "private", first_name: "J" }, text: "carte" } },
    } as Update);
  const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.payload.text));
  return { app, rec, calls, jobs, text, press, sent, notifier };
}

async function pendingDraft(email = "chef@chalet.example") {
  const leadId = await insertLead(db, { name: "Chalet <b>Étoile</b>", email, status: "draft_ready", score: 88, needs: ["site"], offer: "Site vitrine (1 290 €)", audit: ({ observations: ["Pas de version anglaise"] }) });
  const draftId = await insertDraft(db, { lead_id: leadId, subject: "Votre site en anglais", body: "Bonjour, …" });
  return { leadId, draftId };
}

beforeEach(async () => {
  await makeRepo(db).settings.set("paused", false);
});

describe("bot Telegram", () => {
  it("ignore les inconnus et leur donne seulement leur identifiant sur /start", async () => {
    const h = harness();
    await h.text("/stats", 999);
    await h.text("/start", 999);
    assert.deepEqual(h.sent(), ["Accès refusé. Identifiant de cette conversation : 999"]);
  });

  it("refuse les boutons venant d'une autre conversation", async () => {
    const h = harness();
    const { draftId } = await pendingDraft("intrus@x.example");
    await h.press(`sendok:${draftId}`, 999);
    assert.equal(h.rec.mails.length, 0);
    const d = await getDraft(db, draftId);
    assert.equal(d!.status, "pending");
  });

  it("affiche une carte avec les boutons et échappe le HTML", async () => {
    const h = harness();
    const { draftId } = await pendingDraft("carte@x.example");
    await h.notifier.draftCard(draftId);
    const card = h.calls.find((c) => c.method === "sendMessage")!;
    assert.match(String(card.payload.text), /Chalet &lt;b&gt;Étoile&lt;\/b&gt;/);
    assert.match(String(card.payload.text), /Pas de version anglaise/);
    // Badges en tête : priorité (score 88) et besoin
    assert.match(String(card.payload.text), /^🔥 Prioritaire · 🌐 Site web/);
    assert.match(String(card.payload.text), /✉️ <b>E-mail prêt<\/b> → carte@x\.example/);
    const buttons = JSON.stringify(card.payload.reply_markup);
    assert.match(buttons, /send:\d+/);
    const d = await getDraft(db, draftId);
    assert.ok(d!.telegram_message_id);
  });

  it("n'envoie qu'après confirmation, puis met à jour la carte", async () => {
    const h = harness();
    const { draftId, leadId } = await pendingDraft("ok@x.example");
    await h.press(`send:${draftId}`);
    assert.equal(h.rec.mails.length, 0, "le premier appui ne fait que demander confirmation");
    const confirm = h.calls.find((c) => c.method === "editMessageReplyMarkup")!;
    assert.match(JSON.stringify(confirm.payload.reply_markup), /Oui, envoyer à ok@x\.example/);

    await h.press(`sendok:${draftId}`);
    assert.equal(h.rec.mails.length, 1);
    const edited = h.calls.filter((c) => c.method === "editMessageText").at(-1)!;
    assert.match(String(edited.payload.text), /Envoyé/);
    const lead = await getLead(db, leadId);
    assert.equal(lead!.status, "contacted");

    await h.press(`sendok:${draftId}`);
    assert.equal(h.rec.mails.length, 1, "un second appui ne renvoie rien");
  });

  it("« Ignorer » écarte le prospect", async () => {
    const h = harness();
    const { draftId, leadId } = await pendingDraft("skip@x.example");
    await h.press(`skip:${draftId}`);
    const lead = await getLead(db, leadId);
    assert.equal(lead!.status, "discarded");
  });

  it("« Modifier » demande la consigne puis renvoie une nouvelle carte", async () => {
    const h = harness([{ subject: "Plus court", body: "Bonjour, deux lignes." }]);
    const { draftId } = await pendingDraft("edit@x.example");
    await h.press(`edit:${draftId}`);
    assert.match(h.sent().at(-1)!, /Que faut-il changer/);
    await h.text("fais plus court");
    assert.match(h.rec.aiCalls[0]!.prompt, /Consigne de Jérémy : fais plus court/);
    const d = await getDraft(db, draftId);
    assert.equal(d!.subject, "Plus court");
    assert.match(h.sent().at(-1)!, /Plus court/);
  });

  it("une action proposée par l'IA attend le feu vert", async () => {
    const h = harness([{ reply: "Je peux mettre en pause.", action: { type: "pause", lead_id: null, instruction: null } }]);
    await h.text("mets tout en pause stp");
    assert.equal(await makeRepo(db).settings.get("paused", false), false, "rien n'est fait avant validation");
    const proposal = h.calls.filter((c) => c.method === "sendMessage").at(-1)!;
    const token = /act:yes:(\w+)/.exec(JSON.stringify(proposal.payload.reply_markup))![1]!;
    await h.press(`act:yes:${token}`);
    assert.equal(await makeRepo(db).settings.get("paused", false), true);
  });

  it("les commandes lancent les tâches en arrière-plan", async () => {
    const h = harness();
    await h.text("/chercher");
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(h.jobs, ["collect"]);
    assert.match(h.sent().join("\n"), /Recherche de prospects terminé : 3 nouveaux/);
  });

  it("/stats répond avec les chiffres", async () => {
    const h = harness();
    await h.text("/stats");
    assert.match(h.sent().at(-1)!, /prospects/);
  });

  it("/top liste les meilleurs prospects, du meilleur au moins bon", async () => {
    const h = harness();
    await insertLead(db, { name: "Top Moyen", status: "qualified", score: 61, phone: "04 79 00 00 01" });
    await insertLead(db, { name: "Top <Premier>", status: "draft_ready", score: 97, email: "top@x.example", offer: "Site vitrine (1 290 €)", angle: "Pas de réservation." });
    await insertLead(db, { name: "Top Écarté", status: "discarded", score: 99 });
    await h.text("/top 50");
    const msg = h.sent().at(-1)!;
    assert.ok(msg.indexOf("Top &lt;Premier&gt;") < msg.indexOf("Top Moyen"), "trié par score, HTML échappé");
    assert.ok(!msg.includes("Top Écarté"), "pas les prospects écartés");
    assert.match(msg, /brouillon prêt/);
    assert.match(msg, /📞 04 79 00 00 01/);
  });

  it("/brouillons renvoie aussi les brouillons déjà montrés", async () => {
    const h = harness();
    const { draftId } = await pendingDraft("deja-vu@x.example");
    await h.notifier.draftCard(draftId);
    const before = h.sent().length;
    await h.text("/brouillons");
    const after = h.sent().slice(before);
    assert.match(after[0]!, /en attente/);
    assert.ok(after.some((t) => t.includes("Chalet &lt;b&gt;Étoile&lt;/b&gt;")), "la carte est renvoyée");
  });

  describe("dans un groupe", () => {
    const GROUP = -100123;
    const FRIEND = 5555;
    const OPERATOR = 6666;
    const group = (answers: unknown[] = []) =>
      harness(answers, { TELEGRAM_CHAT_ID: String(GROUP), TELEGRAM_ADMIN_ID: String(ME), TELEGRAM_USERS: `${OPERATOR}:stats+run` });

    it("un membre sans droit ne peut ni lancer de tâche ni écrire à l'agent", async () => {
      const h = group();
      for (const cmd of ["/stats", "/etudier", "/chercher", "/pause", "réécris tout"]) await h.text(cmd, GROUP, FRIEND);
      assert.deepEqual(h.jobs, []);
      assert.equal(h.rec.aiCalls.length, 0);
      assert.deepEqual(h.sent(), []);
      assert.equal(await makeRepo(db).settings.get("paused", false), false);
    });

    it("un membre sans droit ne peut pas envoyer un brouillon : « lecture seule »", async () => {
      const h = group();
      const { draftId } = await pendingDraft("groupe@x.example");
      for (const b of [`send:${draftId}`, `sendok:${draftId}`, `skip:${draftId}`, `edit:${draftId}`]) await h.press(b, GROUP, FRIEND);
      assert.equal(h.rec.mails.length, 0);
      assert.equal((await getDraft(db, draftId))!.status, "pending");
      const answers = h.calls.filter((c) => c.method === "answerCallbackQuery").map((c) => String(c.payload.text));
      assert.equal(answers.length, 4);
      assert.ok(answers.every((a) => a.startsWith("Lecture seule")));
    });

    it("l'admin garde tous les droits dans le groupe", async () => {
      const h = group();
      const { draftId } = await pendingDraft("admin-groupe@x.example");
      await h.press(`sendok:${draftId}`, GROUP, ME);
      assert.equal(h.rec.mails.length, 1);
      await h.text("/pause", GROUP, ME);
      assert.equal(await makeRepo(db).settings.get("paused", false), true);
    });

    it("un membre n'a que les droits qu'on lui a donnés", async () => {
      const h = group();
      await h.text("/etudier", GROUP, OPERATOR);
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(h.jobs, ["enrich"]);
      await h.text("/pause", GROUP, OPERATOR);
      assert.equal(await makeRepo(db).settings.get("paused", false), false);
      const { draftId } = await pendingDraft("operateur@x.example");
      await h.press(`sendok:${draftId}`, GROUP, OPERATOR);
      assert.equal(h.rec.mails.length, 0);
    });

    it("lit les droits de la configuration et refuse une faute de frappe", () => {
      const users = parseUsers(" 123:stats+run , 456:drafts ");
      assert.deepEqual([...users.get(123)!], ["stats", "run"]);
      assert.deepEqual([...users.get(456)!], ["drafts"]);
      assert.throws(() => parseUsers("123:envoyer"), /droit inconnu « envoyer »/);
      assert.throws(() => parseUsers("abc:stats"), /identifiant invalide/);
    });
  });

  describe("commerciaux", () => {
    const GROUP = -100777;
    let nextTg = 8100;
    const group = (answers: unknown[] = []) => harness(answers, { TELEGRAM_CHAT_ID: String(GROUP), TELEGRAM_ADMIN_ID: String(ME) });
    const to = (h: ReturnType<typeof harness>, chat: number) => h.calls.filter((c) => c.method === "sendMessage" && c.payload.chat_id === chat).map((c) => String(c.payload.text));

    // Un commercial invité, qui ouvre son lien en privé avec le bot
    async function joined(h: ReturnType<typeof harness>, name: string, rights: string[] = ["prendre"]) {
      const r = await inviteSeller(h.app, name);
      assert.ok(!("error" in r));
      const tg = ++nextTg;
      await h.text(`/start ${r.token}`, tg, tg);
      await setSellerRights(h.app, r.seller.id, rights);
      return { id: r.seller.id, tg };
    }

    it("le lien d'invitation lie le compte et prévient le groupe ; un inconnu reste dehors", async () => {
      const h = group();
      const { tg } = await joined(h, "Simon");
      assert.match(to(h, tg)[0]!, /Salut Simon/);
      assert.match(to(h, GROUP).at(-1)!, /Simon<\/b> a rejoint/);
      assert.ok(h.calls.some((c) => c.method === "setMyCommands"), "il reçoit ses commandes à lui");

      await h.text("/mes", 8999, 8999);
      await h.text("/start", 8999, 8999);
      await h.text("/start pas-un-vrai-jeton-du-tout-0000000", 8999, 8999);
      assert.deepEqual(to(h, 8999), ["Accès refusé. Identifiant de cette conversation : 8999", "Lien d'invitation invalide."], "/mes ne reçoit aucune réponse");
    });

    it("« Je prends » dans le groupe : la fiche part en privé, le groupe est prévenu", async () => {
      const h = group();
      const simon = await joined(h, "Simon G");
      const { draftId, leadId } = await pendingDraft("prise@x.example");
      await h.notifier.draftCard(draftId);
      const card = h.calls.filter((c) => c.method === "sendMessage" && c.payload.chat_id === GROUP).at(-1)!;
      assert.match(JSON.stringify(card.payload.reply_markup), new RegExp(`take:${leadId}:${draftId}`));

      await h.press(`take:${leadId}:${draftId}`, GROUP, 5555);
      assert.equal((await getLead(db, leadId))!.assigned_to, null, "un membre qui n'est pas commercial ne prend rien");

      await h.press(`take:${leadId}:${draftId}`, GROUP, ME);
      assert.equal((await getLead(db, leadId))!.assigned_to, null, "l'admin attribue depuis le tableau de bord");

      await h.press(`take:${leadId}:${draftId}`, GROUP, simon.tg);
      assert.equal((await getLead(db, leadId))!.assigned_to, simon.id);
      const fiche = h.calls.filter((c) => c.method === "sendMessage" && c.payload.chat_id === simon.tg).at(-1)!;
      assert.match(String(fiche.payload.text), /Étape : <b>🆕 À contacter/);
      assert.match(JSON.stringify(fiche.payload.reply_markup), new RegExp(`stg:${leadId}:rdv`));
      assert.match(to(h, GROUP).at(-1)!, /Simon G<\/b> prend/);
      const edit = h.calls.filter((c) => c.method === "editMessageReplyMarkup").at(-1)!;
      assert.ok(!JSON.stringify(edit.payload.reply_markup).includes("take:"), "le bouton disparaît de la carte");
    });

    it("les commandes d'un commercial lui répondent en privé, jamais dans le groupe", async () => {
      const h = group();
      const simon = await joined(h, "Simon H");
      const id = await insertLead(db, { name: "Libre H", status: "qualified", score: 99, phone: "04 00 00 00 00" });
      const before = to(h, GROUP).length;
      await h.text("/dispo", GROUP, simon.tg);
      await h.text("/connexion", GROUP, simon.tg);
      assert.equal(to(h, GROUP).length, before, "rien dans le groupe, surtout pas le lien de connexion");
      const dms = to(h, simon.tg);
      assert.ok(dms.some((t) => t.includes("Libre H")));
      assert.ok(dms.some((t) => /\/connexion\/[A-Za-z0-9_-]{32}/.test(t)));
      const kb = h.calls.filter((c) => c.payload.chat_id === simon.tg).map((c) => JSON.stringify(c.payload.reply_markup ?? ""));
      assert.ok(kb.some((k) => k.includes(`take:${id}`)));
    });

    it("étapes, note et /mes : seulement sur ses prospects", async () => {
      const h = group();
      const simon = await joined(h, "Simon I");
      const paul = await joined(h, "Paul I");
      const id = await insertLead(db, { name: "Resto I", status: "draft_ready", score: 77 });
      await h.press(`take:${id}`, simon.tg, simon.tg);

      await h.press(`stg:${id}:gagne`, paul.tg, paul.tg);
      assert.equal((await getLead(db, id))!.stage, "a_contacter", "Paul ne touche pas au prospect de Simon");
      await h.text(`/fiche ${id}`, paul.tg, paul.tg);
      assert.match(to(h, paul.tg).at(-1)!, /pas dans ton portefeuille/);

      await h.press(`stg:${id}:a_rappeler`, simon.tg, simon.tg);
      assert.equal((await getLead(db, id))!.stage, "a_rappeler");
      assert.ok(h.calls.some((c) => c.method === "editMessageText" && String(c.payload.text).includes("À rappeler")));

      await h.press(`note:${id}`, simon.tg, simon.tg);
      await h.text("Gérant absent, rappeler à 18 h", simon.tg, simon.tg);
      assert.match(to(h, simon.tg).at(-1)!, /Gérant absent, rappeler à 18 h/);

      await h.text("/mes", simon.tg, simon.tg);
      assert.match(to(h, simon.tg).at(-1)!, /⏰ À rappeler<\/b>\n• Resto I/);
      await h.text("/mes", paul.tg, paul.tg);
      assert.ok(!to(h, paul.tg).at(-1)!.includes("Resto I"));
    });

    it("envoyer un e-mail : seulement avec le droit, et pour ses propres prospects", async () => {
      const h = group();
      const sans = await joined(h, "Sans Droit", ["prendre"]);
      const avec = await joined(h, "Avec Droit", ["prendre", "envoyer"]);
      const mine = await pendingDraft("mien@x.example");
      const theirs = await pendingDraft("autre@x.example");
      await h.press(`take:${mine.leadId}`, avec.tg, avec.tg);
      await h.press(`take:${theirs.leadId}`, sans.tg, sans.tg);

      await h.press(`sendok:${theirs.draftId}`, sans.tg, sans.tg);
      await h.press(`sendok:${theirs.draftId}`, avec.tg, avec.tg);
      assert.equal(h.rec.mails.length, 0, "ni sans le droit, ni sur le prospect d'un autre");

      await h.text("/brouillons", avec.tg, avec.tg);
      assert.ok(to(h, avec.tg).some((t) => t.includes("mien@x.example")));
      await h.press(`sendok:${mine.draftId}`, avec.tg, avec.tg);
      assert.deepEqual(h.rec.mails.map((m) => m.to), ["mien@x.example"]);
      assert.equal((await getLead(db, mine.leadId))!.assigned_to, avec.id);
    });

    it("un commercial désactivé perd l'accès au bot tout de suite", async () => {
      const h = group();
      const s = await joined(h, "Parti J");
      await setSellerActive(h.app, s.id, false);
      const before = h.calls.length;
      await h.text("/mes", s.tg, s.tg);
      await h.text("/mes", GROUP, s.tg);
      assert.equal(h.calls.length, before);
    });
  });
});
