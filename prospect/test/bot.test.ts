import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Update } from "grammy/types";
import { freshDb, insertLead, makeApp } from "./helpers.ts";
import type { Sql } from "../src/db/index.ts";
import { getSetting } from "../src/db/index.ts";
import { createBot, type JobName } from "../src/bot/index.ts";

// On fait tourner le vrai bot grammY, mais ses appels à l'API Telegram sont interceptés.

let db: Awaited<ReturnType<typeof freshDb>>;
let sql: Sql;
before(async () => {
  db = await freshDb();
  sql = db.sql;
});
after(async () => db.drop());

const ME = 4242;
type Call = { method: string; payload: Record<string, unknown> };

function harness(answers: unknown[] = []) {
  const { app, rec } = makeApp(sql, { answers });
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
  const text = (t: string, chat = ME) =>
    bot.handleUpdate({
      update_id: ++updateId,
      message: { message_id: ++updateId, date: 0, chat: { id: chat, type: "private", first_name: "J" }, from: { id: chat, is_bot: false, first_name: "J" }, text: t, ...(t.startsWith("/") ? { entities: [{ type: "bot_command", offset: 0, length: t.split(" ")[0]!.length }] } : {}) },
    } as Update);
  const press = (data: string, chat = ME) =>
    bot.handleUpdate({
      update_id: ++updateId,
      callback_query: { id: String(updateId), chat_instance: "x", data, from: { id: chat, is_bot: false, first_name: "J" }, message: { message_id: 101, date: 0, chat: { id: chat, type: "private", first_name: "J" }, text: "carte" } },
    } as Update);
  const sent = () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.payload.text));
  return { app, rec, calls, jobs, text, press, sent, notifier };
}

async function pendingDraft(email = "chef@chalet.example") {
  const leadId = await insertLead(sql, { name: "Chalet <b>Étoile</b>", email, status: "draft_ready", score: 88, offer: "Site vitrine (990 €)", audit: sql.json({ observations: ["Pas de version anglaise"] }) });
  const [d] = await sql<{ id: number }[]>`INSERT INTO drafts (lead_id, subject, body) VALUES (${leadId}, 'Votre site en anglais', 'Bonjour, …') RETURNING id`;
  return { leadId, draftId: d!.id };
}

beforeEach(async () => {
  await sql`UPDATE settings SET value = 'false'::jsonb WHERE key = 'paused'`;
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
    const [d] = await sql`SELECT status FROM drafts WHERE id = ${draftId}`;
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
    const [d] = await sql`SELECT telegram_message_id FROM drafts WHERE id = ${draftId}`;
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
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${leadId}`;
    assert.equal(lead!.status, "contacted");

    await h.press(`sendok:${draftId}`);
    assert.equal(h.rec.mails.length, 1, "un second appui ne renvoie rien");
  });

  it("« Ignorer » écarte le prospect", async () => {
    const h = harness();
    const { draftId, leadId } = await pendingDraft("skip@x.example");
    await h.press(`skip:${draftId}`);
    const [lead] = await sql`SELECT status FROM leads WHERE id = ${leadId}`;
    assert.equal(lead!.status, "discarded");
  });

  it("« Modifier » demande la consigne puis renvoie une nouvelle carte", async () => {
    const h = harness([{ subject: "Plus court", body: "Bonjour, deux lignes." }]);
    const { draftId } = await pendingDraft("edit@x.example");
    await h.press(`edit:${draftId}`);
    assert.match(h.sent().at(-1)!, /Que faut-il changer/);
    await h.text("fais plus court");
    assert.match(h.rec.aiCalls[0]!.prompt, /Consigne de Jérémy : fais plus court/);
    const [d] = await sql`SELECT subject, body FROM drafts WHERE id = ${draftId}`;
    assert.equal(d!.subject, "Plus court");
    assert.match(h.sent().at(-1)!, /Plus court/);
  });

  it("une action proposée par l'IA attend le feu vert", async () => {
    const h = harness([{ reply: "Je peux mettre en pause.", action: { type: "pause", lead_id: null, instruction: null } }]);
    await h.text("mets tout en pause stp");
    assert.equal(await getSetting(sql, "paused", false), false, "rien n'est fait avant validation");
    const proposal = h.calls.filter((c) => c.method === "sendMessage").at(-1)!;
    const token = /act:yes:(\w+)/.exec(JSON.stringify(proposal.payload.reply_markup))![1]!;
    await h.press(`act:yes:${token}`);
    assert.equal(await getSetting(sql, "paused", false), true);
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
});
