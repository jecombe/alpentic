import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Update } from "grammy/types";
import { freshDb, getDraft, getLead, insertDraft, insertLead, makeApp } from "./helpers.ts";
import type { Db } from "../src/db/index.ts";
import { makeRepo } from "../src/db/repo.ts";
import { createBot, type JobName } from "../src/bot/index.ts";
import { parseUsers } from "../src/bot/access.ts";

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
  const leadId = await insertLead(db, { name: "Chalet <b>Étoile</b>", email, status: "draft_ready", score: 88, offer: "Site vitrine (1 290 €)", audit: ({ observations: ["Pas de version anglaise"] }) });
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
});
