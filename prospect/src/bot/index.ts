import { randomBytes } from "node:crypto";
import { Bot, InlineKeyboard, type Context } from "grammy";
import type { App, DraftRow, LeadRow, Notifier } from "../app.ts";
import { getSetting, logEvent, one, setSetting } from "../db/index.ts";
import { sendApprovedDraft } from "../mail/send.ts";
import { chatSchema, chatSystem, rewriteSchema, rewriteSystem } from "../ai/prompts.ts";
import { nafLabel } from "../naf.ts";
import { statsLine } from "../text.ts";
import { draftCard, draftStatusLine, esc, opportunityCard } from "./format.ts";

// Le bot ne répond qu'à toi (TELEGRAM_CHAT_ID). Tout envoi d'e-mail passe par deux appuis :
// « Envoyer », puis « Oui, envoyer à … ». Les actions proposées par l'IA attendent aussi ton feu vert.

export type JobName = "collect" | "enrich" | "digest" | "inbox";
export type RunJob = (name: JobName, args?: { leadIds?: number[] }) => Promise<Record<string, unknown>>;

const HELP = `<b>Agent de prospection Alpentic</b>

Chaque nuit, je cherche de nouveaux prospects en Tarentaise, j'étudie leur présence en ligne et je prépare des e-mails. Le matin, je t'envoie les brouillons : rien ne part sans ton accord.

/resume : le point du jour et les brouillons à valider
/stats : les chiffres
/chercher : lancer une recherche de prospects maintenant
/etudier : étudier les prospects en attente
/pause, /reprendre : suspendre ou relancer les tâches automatiques

Tu peux aussi m'écrire normalement : « montre-moi les restaurants de Tignes », « réécris le mail du prospect 12 en plus court »…`;

const cardKeyboard = (draftId: number) =>
  new InlineKeyboard().text("✅ Envoyer", `send:${draftId}`).text("✏️ Modifier", `edit:${draftId}`).row().text("⏭ Ignorer", `skip:${draftId}`);

type PendingAction = { type: string; leadId: number | null; instruction: string | null; label: string };

export function createBot(app: App, runJob: RunJob, opts: { botInfo?: Bot["botInfo"] } = {}) {
  const bot = new Bot(app.config.TELEGRAM_BOT_TOKEN, opts.botInfo ? { botInfo: opts.botInfo } : {});
  const chatId = app.config.TELEGRAM_CHAT_ID;
  const dashboard = app.config.PUBLIC_URL.startsWith("https://") ? app.config.PUBLIC_URL : undefined;
  const pendingEdit = new Map<number, number>(); // chat → brouillon en cours de modification
  const pendingActions = new Map<string, PendingAction>();

  const loadDraft = async (id: number) => {
    const [row] = await app.sql<(DraftRow & { lead: LeadRow })[]>`
      SELECT d.*, to_jsonb(l) AS lead FROM drafts d JOIN leads l ON l.id = d.lead_id WHERE d.id = ${id}
    `;
    if (!row) return null;
    const lead = { ...row.lead, opened_on: row.lead.opened_on ? new Date(row.lead.opened_on) : null } as LeadRow;
    return { draft: row as DraftRow, lead };
  };

  // ── Ce que les tâches envoient ──────────────────────────────────────────────
  const raw: Notifier = {
    async text(html) {
      await bot.api.sendMessage(chatId, html, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    },
    async draftCard(draftId) {
      const found = await loadDraft(draftId);
      if (!found || found.draft.status !== "pending") return;
      const msg = await bot.api.sendMessage(chatId, draftCard(found.lead, found.draft, { dashboardUrl: dashboard }), {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: cardKeyboard(draftId),
      });
      await app.sql`UPDATE drafts SET telegram_message_id = ${msg.message_id} WHERE id = ${draftId}`;
    },
    async opportunity(id) {
      const [o] = await app.sql<{ title: string; buyer: string | null; url: string | null; deadline: Date | null; summary: string | null; relevance: number | null; source: string }[]>`
        SELECT title, buyer, url, deadline, summary, relevance, source FROM opportunities WHERE id = ${id}
      `;
      if (!o) return;
      await bot.api.sendMessage(chatId, opportunityCard(o), {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: new InlineKeyboard().text("👍 Intéressant", `opp:yes:${id}`).text("👎 Pas pour moi", `opp:no:${id}`),
      });
    },
  };

  // Une notification ratée (Telegram injoignable) est notée au journal sans interrompre la tâche.
  // Un brouillon dont la carte n'est pas partie sera reproposé au prochain résumé.
  const guard =
    <A extends unknown[]>(what: string, fn: (...a: A) => Promise<void>) =>
    async (...a: A) => {
      try {
        await fn(...a);
      } catch (err) {
        await logEvent(app.sql, "error", `Telegram (${what}) : ${err instanceof Error ? err.message : String(err)}`).catch(() => {});
      }
    };
  const notifier: Notifier = {
    text: guard("message", raw.text),
    draftCard: guard("carte", raw.draftCard),
    opportunity: guard("opportunité", raw.opportunity),
  };

  // Lance une tâche sans bloquer le bot, et rend compte à la fin
  const background = (ctx: Context, name: JobName, label: string, args?: { leadIds?: number[] }) => {
    void ctx.reply(`${label}… je te dis quand c'est fini.`);
    runJob(name, args)
      .then((stats) => notifier.text(`✔️ ${esc(label)} terminé : ${esc(statsLine(stats))}`))
      .catch((err) => notifier.text(`⚠️ ${esc(label)} a échoué : ${esc(err instanceof Error ? err.message : String(err))}`));
  };

  // ── Sécurité : un seul interlocuteur ────────────────────────────────────────
  bot.use(async (ctx, next) => {
    if (ctx.chat?.id === chatId || ctx.callbackQuery?.message?.chat.id === chatId) return next();
    if (ctx.message?.text?.startsWith("/start")) {
      await ctx.reply(`Accès refusé. Identifiant de cette conversation : ${ctx.chat?.id}`);
    }
  });

  bot.command(["start", "aide", "help"], (ctx) => ctx.reply(HELP, { parse_mode: "HTML" }));

  bot.command("stats", async (ctx) => {
    const rows = await app.sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM leads GROUP BY status`;
    const by = Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
    const m = one(await app.sql<{ sent: number; today: number; pending: number }[]>`
      SELECT count(*) FILTER (WHERE status = 'sent')::int AS sent,
             count(*) FILTER (WHERE status = 'sent' AND sent_at > date_trunc('day', now()))::int AS today,
             count(*) FILTER (WHERE status = 'pending')::int AS pending
      FROM drafts
    `);
    const paused = await getSetting(app.sql, "paused", false);
    const total = rows.reduce((a, r) => a + r.n, 0);
    await ctx.reply(
      [
        `<b>Prospection</b>${paused ? " (en pause)" : ""}`,
        `${total} prospects, dont ${by.new ?? 0} à étudier`,
        `${(by.qualified ?? 0) + (by.draft_ready ?? 0)} intéressants, ${by.discarded ?? 0} écartés`,
        `${m.pending} brouillons en attente`,
        `${m.sent} e-mails envoyés (${m.today} aujourd'hui)`,
        `${by.replied ?? 0} réponses, ${by.won ?? 0} clients gagnés`,
        dashboard ? `\n<a href="${dashboard}">Tableau de bord</a>` : "",
      ].join("\n"),
      { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
    );
  });

  bot.command("resume", (ctx) => background(ctx, "digest", "Résumé"));
  bot.command("chercher", (ctx) => background(ctx, "collect", "Recherche de prospects"));
  bot.command("etudier", (ctx) => background(ctx, "enrich", "Étude des prospects"));
  bot.command("pause", async (ctx) => {
    await setSetting(app.sql, "paused", true);
    await ctx.reply("⏸ Tâches automatiques en pause. /reprendre pour les relancer.");
  });
  bot.command("reprendre", async (ctx) => {
    await setSetting(app.sql, "paused", false);
    await ctx.reply("▶️ C'est reparti.");
  });

  // ── Boutons des cartes ──────────────────────────────────────────────────────
  bot.callbackQuery(/^send:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await loadDraft(id);
    if (!found || found.draft.status !== "pending") return ctx.answerCallbackQuery("Ce brouillon n'est plus en attente.");
    await ctx.editMessageReplyMarkup({
      reply_markup: new InlineKeyboard().text(`Oui, envoyer à ${found.lead.email}`, `sendok:${id}`).row().text("Annuler", `back:${id}`),
    });
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^back:(\d+)$/, async (ctx) => {
    await ctx.editMessageReplyMarkup({ reply_markup: cardKeyboard(Number(ctx.match[1])) });
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^sendok:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    await ctx.answerCallbackQuery("Envoi…");
    await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
    const result = await sendApprovedDraft(app, id);
    const found = await loadDraft(id);
    if (!found) return;
    const status = result.ok ? draftStatusLine({ status: "sent" }, `à ${result.to}`) : `⚠️ Pas envoyé : ${result.reason}`;
    await ctx.editMessageText(`${draftCard(found.lead, found.draft, { dashboardUrl: dashboard })}\n\n<b>${esc(status)}</b>`, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: result.ok ? { inline_keyboard: [] } : cardKeyboard(id),
    });
  });

  bot.callbackQuery(/^skip:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await loadDraft(id);
    if (!found || found.draft.status !== "pending") return ctx.answerCallbackQuery("Déjà traité.");
    await app.sql`UPDATE drafts SET status = 'rejected', decided_at = now() WHERE id = ${id}`;
    if (found.draft.kind === "first") await app.sql`UPDATE leads SET status = 'discarded', updated_at = now() WHERE id = ${found.lead.id}`;
    await logEvent(app.sql, "draft.rejected", `Brouillon ignoré pour ${found.lead.name}`, { leadId: found.lead.id });
    await ctx.editMessageText(`${draftCard(found.lead, found.draft)}\n\n<b>⏭ Ignoré</b>`, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    await ctx.answerCallbackQuery("Ignoré");
  });

  bot.callbackQuery(/^edit:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await loadDraft(id);
    if (!found || found.draft.status !== "pending") return ctx.answerCallbackQuery("Ce brouillon n'est plus en attente.");
    pendingEdit.set(chatId, id);
    await ctx.answerCallbackQuery();
    await ctx.reply(`Que faut-il changer dans l'e-mail pour <b>${esc(found.lead.name)}</b> ?`, {
      parse_mode: "HTML",
      reply_markup: { force_reply: true, input_field_placeholder: "ex. plus court, parle de la réservation en ligne" },
    });
  });

  bot.callbackQuery(/^opp:(yes|no):(\d+)$/, async (ctx) => {
    const yes = ctx.match[1] === "yes";
    await app.sql`UPDATE opportunities SET status = ${yes ? "interested" : "dismissed"} WHERE id = ${Number(ctx.match[2])}`;
    await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
    await ctx.answerCallbackQuery(yes ? "Noté comme intéressant" : "Écarté");
  });

  bot.callbackQuery(/^act:(yes|no):(\w+)$/, async (ctx) => {
    const action = pendingActions.get(ctx.match[2]!);
    pendingActions.delete(ctx.match[2]!);
    await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
    if (!action) return ctx.answerCallbackQuery("Cette proposition a expiré.");
    if (ctx.match[1] === "no") return ctx.answerCallbackQuery("D'accord, je ne fais rien.");
    await ctx.answerCallbackQuery("C'est parti");
    await executeAction(ctx, action);
  });

  // ── Messages libres ─────────────────────────────────────────────────────────
  bot.on("message:text", async (ctx) => {
    const editing = pendingEdit.get(chatId);
    if (editing) {
      pendingEdit.delete(chatId);
      return rewriteDraft(ctx, editing, ctx.message.text);
    }
    await ctx.replyWithChatAction("typing");
    try {
      const { data } = await app.ai({ system: chatSystem, prompt: `${await chatContext()}\n\nMessage de Jérémy : ${ctx.message.text}`, schema: chatSchema });
      await logEvent(app.sql, "chat", `Discussion : ${ctx.message.text.slice(0, 120)}`);
      const a = data.action;
      if (a.type === "none") return ctx.reply(data.reply);
      const token = randomBytes(6).toString("hex");
      const label = actionLabel(a.type, a.lead_id, a.instruction);
      pendingActions.set(token, { type: a.type, leadId: a.lead_id, instruction: a.instruction, label });
      await ctx.reply(`${data.reply}\n\nJe propose : ${label}`, {
        reply_markup: new InlineKeyboard().text("✅ Oui", `act:yes:${token}`).text("Non", `act:no:${token}`),
      });
    } catch (err) {
      await ctx.reply(`Je n'ai pas pu répondre : ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  async function rewriteDraft(ctx: Context, draftId: number, instruction: string) {
    const found = await loadDraft(draftId);
    if (!found || found.draft.status !== "pending") return void (await ctx.reply("Ce brouillon n'est plus en attente."));
    await ctx.replyWithChatAction("typing");
    try {
      const { data } = await app.ai({
        system: rewriteSystem,
        prompt: `Prospect : ${found.lead.name} (${nafLabel(found.lead.naf)}, ${found.lead.commune}).\nE-mail actuel :\nObjet : ${found.draft.subject}\n\n${found.draft.body}\n\nConsigne de Jérémy : ${instruction}`,
        schema: rewriteSchema,
      });
      await app.sql`UPDATE drafts SET subject = ${data.subject}, body = ${data.body} WHERE id = ${draftId}`;
      await logEvent(app.sql, "draft.edited", `Brouillon modifié pour ${found.lead.name} : « ${instruction.slice(0, 80)} »`, { leadId: found.lead.id });
      // L'ancienne carte perd ses boutons, la nouvelle version arrive en dessous
      if (found.draft.telegram_message_id) {
        await bot.api.editMessageReplyMarkup(chatId, found.draft.telegram_message_id, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
      }
      await notifier.draftCard(draftId);
    } catch (err) {
      await ctx.reply(`Réécriture impossible : ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function executeAction(ctx: Context, a: PendingAction) {
    switch (a.type) {
      case "pause":
        await setSetting(app.sql, "paused", true);
        return void (await ctx.reply("⏸ En pause."));
      case "resume":
        await setSetting(app.sql, "paused", false);
        return void (await ctx.reply("▶️ C'est reparti."));
      case "run_collect":
        return background(ctx, "collect", "Recherche de prospects");
      case "run_enrich":
        return background(ctx, "enrich", "Étude des prospects");
      case "research":
        if (!a.leadId) break;
        await app.sql`UPDATE leads SET status = 'new', research_error = NULL WHERE id = ${a.leadId} AND status NOT IN ('contacted','replied','won','do_not_contact')`;
        return background(ctx, "enrich", `Nouvelle étude du prospect ${a.leadId}`, { leadIds: [a.leadId] });
      case "rewrite": {
        if (!a.leadId) break;
        const [d] = await app.sql<{ id: number }[]>`SELECT id FROM drafts WHERE lead_id = ${a.leadId} AND status = 'pending' ORDER BY id DESC LIMIT 1`;
        if (!d) return void (await ctx.reply("Aucun brouillon en attente pour ce prospect."));
        return rewriteDraft(ctx, d.id, a.instruction ?? "améliore-le");
      }
      case "set_status": {
        const allowed = ["won", "lost", "discarded", "do_not_contact", "qualified"];
        if (!a.leadId || !a.instruction || !allowed.includes(a.instruction)) break;
        await app.sql`UPDATE leads SET status = ${a.instruction}, updated_at = now() WHERE id = ${a.leadId}`;
        if (a.instruction === "do_not_contact") {
          await app.sql`INSERT INTO optouts (email, reason) SELECT email, 'demande manuelle' FROM leads WHERE id = ${a.leadId} AND email IS NOT NULL ON CONFLICT DO NOTHING`;
        }
        await logEvent(app.sql, "lead.status", `Statut changé : ${a.instruction}`, { leadId: a.leadId });
        return void (await ctx.reply("C'est noté."));
      }
    }
    await ctx.reply("Je n'ai pas compris quelle action faire.");
  }

  async function chatContext() {
    const leads = await app.sql<{ id: number; name: string; commune: string | null; naf: string | null; score: number | null; status: string; email: string | null }[]>`
      SELECT id, name, commune, naf, score, status, email FROM leads
      WHERE status <> 'new' ORDER BY updated_at DESC LIMIT 40
    `;
    const counts = await app.sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM leads GROUP BY status`;
    const paused = await getSetting(app.sql, "paused", false);
    return [
      `Tâches automatiques : ${paused ? "en pause" : "actives"}.`,
      `Prospects par statut : ${counts.map((c) => `${c.status} ${c.n}`).join(", ") || "aucun"}.`,
      "Derniers prospects étudiés (id, nom, commune, activité, score, statut, e-mail connu) :",
      ...leads.map((l) => `${l.id} | ${l.name} | ${l.commune ?? ""} | ${nafLabel(l.naf)} | ${l.score ?? "?"} | ${l.status} | ${l.email ? "oui" : "non"}`),
    ].join("\n");
  }

  bot.catch(async (err) => {
    await logEvent(app.sql, "error", `Bot Telegram : ${err.message}`).catch(() => {});
  });

  return { bot, notifier };
}

function actionLabel(type: string, leadId: number | null, instruction: string | null) {
  switch (type) {
    case "research": return `relancer l'étude du prospect ${leadId}`;
    case "rewrite": return `réécrire le brouillon du prospect ${leadId} (« ${instruction ?? ""} »)`;
    case "set_status": return `passer le prospect ${leadId} en « ${instruction ?? ""} »`;
    case "pause": return "mettre les tâches automatiques en pause";
    case "resume": return "reprendre les tâches automatiques";
    case "run_collect": return "chercher de nouveaux prospects maintenant";
    case "run_enrich": return "étudier les prospects en attente maintenant";
    default: return type;
  }
}
