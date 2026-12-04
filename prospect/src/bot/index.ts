import { randomBytes } from "node:crypto";
import { Bot, InlineKeyboard, type Context, type NextFunction } from "grammy";
import type { App, Notifier } from "../app.ts";
import type { LeadStatus } from "../db/schema.ts";
import { sendApprovedDraft } from "../mail/send.ts";
import { chatSchema, chatSystem, rewriteSchema, rewriteSystem } from "../ai/prompts.ts";
import { nafLabel } from "../naf.ts";
import { statsLine } from "../text.ts";
import { draftCard, draftStatusLine, esc, opportunityCard, topList } from "./format.ts";
import { makeAccess, type Right } from "./access.ts";

// Le bot ne parle que dans une conversation (TELEGRAM_CHAT_ID : ta conversation privée ou ton
// groupe). Tout le monde y voit les messages, mais seuls toi (TELEGRAM_ADMIN_ID) et les membres
// à qui tu as donné un droit (TELEGRAM_USERS) peuvent agir. Tout envoi d'e-mail passe par deux appuis :
// « Envoyer », puis « Oui, envoyer à … ». Les actions proposées par l'IA attendent aussi ton feu vert.

export type JobName = "collect" | "enrich" | "digest" | "inbox";
export type RunJob = (name: JobName, args?: { leadIds?: number[] }) => Promise<Record<string, unknown>>;

const HELP = `<b>Agent de prospection Alpentic</b>

Chaque nuit, je cherche de nouveaux prospects en Tarentaise, j'étudie leur présence en ligne et je prépare des e-mails. Le matin, je t'envoie les brouillons : rien ne part sans ton accord.

/resume : le point du jour et les brouillons à valider
/stats : les chiffres
/top : les meilleurs prospects en base (/top 20 pour en voir plus)
/brouillons : revoir tous les brouillons en attente, avec leurs boutons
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
  const access = makeAccess(app.config.TELEGRAM_ADMIN_ID ?? chatId, app.config.TELEGRAM_USERS);
  const dashboard = app.config.PUBLIC_URL.startsWith("https://") ? app.config.PUBLIC_URL : undefined;
  const pendingEdit = new Map<number, number>(); // personne → brouillon en cours de modification
  const pendingActions = new Map<string, PendingAction>();

  const loadDraft = (id: number) => app.repo.drafts.withLead(id);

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
      await app.repo.drafts.setTelegramMessage(draftId, msg.message_id);
    },
    async opportunity(id) {
      const o = await app.repo.opportunities.byId(id);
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
        await app.repo.events.log("error", `Telegram (${what}) : ${err instanceof Error ? err.message : String(err)}`).catch(() => {});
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

  // ── Sécurité : une seule conversation, et des droits par personne ───────────
  bot.use(async (ctx, next) => {
    if (ctx.chat?.id === chatId || ctx.callbackQuery?.message?.chat.id === chatId) return next();
    if (ctx.message?.text?.startsWith("/start")) {
      await ctx.reply(`Accès refusé. Identifiant de cette conversation : ${ctx.chat?.id}`);
    }
  });

  // Sans le droit, une commande ou un message est ignoré ; un bouton répond « lecture seule »
  const need = (right: Right) => async (ctx: Context, next: NextFunction) => {
    if (access.can(ctx.from?.id, right)) return next();
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: "Lecture seule : tu n'as pas le droit de faire ça." });
  };

  bot.command(["start", "aide", "help"], (ctx) =>
    ctx.reply(access.can(ctx.from?.id, "admin") ? HELP : `${HELP}\n\n<i>Tu es en lecture seule${ctx.from ? ` (ton identifiant : ${ctx.from.id})` : ""}.</i>`, { parse_mode: "HTML" }),
  );

  bot.command("stats", need("stats"), async (ctx) => {
    const rows = await app.repo.leads.countByStatus();
    const by = Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
    const m = await app.repo.drafts.counts();
    const paused = await app.repo.settings.get("paused", false);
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

  bot.command("top", need("stats"), async (ctx) => {
    const n = Math.min(Math.max(Number.parseInt(ctx.match, 10) || 10, 1), 25);
    const leads = await app.repo.leads.top(n);
    await ctx.reply(topList(leads, { dashboardUrl: dashboard }), { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  });

  bot.command("brouillons", need("stats"), async (ctx) => {
    const pending = await app.repo.drafts.allPending(15);
    if (!pending.length) return void (await ctx.reply("Aucun brouillon en attente. /top pour voir les meilleurs prospects."));
    await ctx.reply(`${pending.length} brouillon${pending.length > 1 ? "s" : ""} en attente, du meilleur prospect au moins bon :`);
    for (const d of pending) await notifier.draftCard(d.id);
  });

  bot.command("resume", need("run"), (ctx) => background(ctx, "digest", "Résumé"));
  bot.command("chercher", need("run"), (ctx) => background(ctx, "collect", "Recherche de prospects"));
  bot.command("etudier", need("run"), (ctx) => background(ctx, "enrich", "Étude des prospects"));
  bot.command("pause", need("admin"), async (ctx) => {
    await app.repo.settings.set("paused", true);
    await ctx.reply("⏸ Tâches automatiques en pause. /reprendre pour les relancer.");
  });
  bot.command("reprendre", need("admin"), async (ctx) => {
    await app.repo.settings.set("paused", false);
    await ctx.reply("▶️ C'est reparti.");
  });

  // ── Boutons des cartes ──────────────────────────────────────────────────────
  bot.callbackQuery(/^send:(\d+)$/, need("drafts"), async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await loadDraft(id);
    if (!found || found.draft.status !== "pending") return ctx.answerCallbackQuery("Ce brouillon n'est plus en attente.");
    await ctx.editMessageReplyMarkup({
      reply_markup: new InlineKeyboard().text(`Oui, envoyer à ${found.lead.email}`, `sendok:${id}`).row().text("Annuler", `back:${id}`),
    });
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^back:(\d+)$/, need("drafts"), async (ctx) => {
    await ctx.editMessageReplyMarkup({ reply_markup: cardKeyboard(Number(ctx.match[1])) });
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^sendok:(\d+)$/, need("drafts"), async (ctx) => {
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

  bot.callbackQuery(/^skip:(\d+)$/, need("drafts"), async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await loadDraft(id);
    if (!found || found.draft.status !== "pending") return ctx.answerCallbackQuery("Déjà traité.");
    await app.repo.drafts.reject(id);
    if (found.draft.kind === "first") await app.repo.leads.setStatus(found.lead.id, "discarded");
    await app.repo.events.log("draft.rejected", `Brouillon ignoré pour ${found.lead.name}`, { leadId: found.lead.id });
    await ctx.editMessageText(`${draftCard(found.lead, found.draft)}\n\n<b>⏭ Ignoré</b>`, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    await ctx.answerCallbackQuery("Ignoré");
  });

  bot.callbackQuery(/^edit:(\d+)$/, need("drafts"), async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await loadDraft(id);
    if (!found || found.draft.status !== "pending") return ctx.answerCallbackQuery("Ce brouillon n'est plus en attente.");
    pendingEdit.set(ctx.from.id, id);
    await ctx.answerCallbackQuery();
    await ctx.reply(`Que faut-il changer dans l'e-mail pour <b>${esc(found.lead.name)}</b> ?`, {
      parse_mode: "HTML",
      reply_markup: { force_reply: true, input_field_placeholder: "ex. plus court, parle de la réservation en ligne" },
    });
  });

  bot.callbackQuery(/^opp:(yes|no):(\d+)$/, need("opportunities"), async (ctx) => {
    const yes = ctx.match[1] === "yes";
    await app.repo.opportunities.setStatus(Number(ctx.match[2]), yes ? "interested" : "dismissed");
    await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
    await ctx.answerCallbackQuery(yes ? "Noté comme intéressant" : "Écarté");
  });

  bot.callbackQuery(/^act:(yes|no):(\w+)$/, need("admin"), async (ctx) => {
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
    const editing = pendingEdit.get(ctx.from.id);
    if (editing && access.can(ctx.from.id, "drafts")) {
      pendingEdit.delete(ctx.from.id);
      return rewriteDraft(ctx, editing, ctx.message.text);
    }
    // La discussion libre peut tout déclencher (avec confirmation) : réservée à l'admin
    if (!access.can(ctx.from.id, "admin")) return;
    await ctx.replyWithChatAction("typing");
    try {
      const { data } = await app.ai({ system: chatSystem, model: app.config.WRITING_MODEL, prompt: `${await chatContext()}\n\nMessage de Jérémy : ${ctx.message.text}`, schema: chatSchema });
      await app.repo.events.log("chat", `Discussion : ${ctx.message.text.slice(0, 120)}`);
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
        model: app.config.WRITING_MODEL,
        prompt: `Prospect : ${found.lead.name} (${nafLabel(found.lead.naf)}, ${found.lead.commune}).\nE-mail actuel :\nObjet : ${found.draft.subject}\n\n${found.draft.body}\n\nConsigne de Jérémy : ${instruction}`,
        schema: rewriteSchema,
      });
      await app.repo.drafts.rewrite(draftId, data.subject, data.body);
      await app.repo.events.log("draft.edited", `Brouillon modifié pour ${found.lead.name} : « ${instruction.slice(0, 80)} »`, { leadId: found.lead.id });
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
        await app.repo.settings.set("paused", true);
        return void (await ctx.reply("⏸ En pause."));
      case "resume":
        await app.repo.settings.set("paused", false);
        return void (await ctx.reply("▶️ C'est reparti."));
      case "run_collect":
        return background(ctx, "collect", "Recherche de prospects");
      case "run_enrich":
        return background(ctx, "enrich", "Étude des prospects");
      case "research":
        if (!a.leadId) break;
        await app.repo.leads.resetForResearch(a.leadId);
        return background(ctx, "enrich", `Nouvelle étude du prospect ${a.leadId}`, { leadIds: [a.leadId] });
      case "rewrite": {
        if (!a.leadId) break;
        const draftId = await app.repo.drafts.latestPendingForLead(a.leadId);
        if (draftId === null) return void (await ctx.reply("Aucun brouillon en attente pour ce prospect."));
        return rewriteDraft(ctx, draftId, a.instruction ?? "améliore-le");
      }
      case "set_status": {
        const allowed: LeadStatus[] = ["won", "lost", "discarded", "do_not_contact", "qualified"];
        const status = allowed.find((s) => s === a.instruction);
        if (!a.leadId || !status) break;
        await app.repo.leads.setStatus(a.leadId, status);
        if (status === "do_not_contact") await app.repo.optouts.addForLead(a.leadId, "demande manuelle");
        await app.repo.events.log("lead.status", `Statut changé : ${a.instruction}`, { leadId: a.leadId });
        return void (await ctx.reply("C'est noté."));
      }
    }
    await ctx.reply("Je n'ai pas compris quelle action faire.");
  }

  async function chatContext() {
    const leads = await app.repo.leads.recentlyWorked(40);
    const counts = await app.repo.leads.countByStatus();
    const paused = await app.repo.settings.get("paused", false);
    return [
      `Tâches automatiques : ${paused ? "en pause" : "actives"}.`,
      `Prospects par statut : ${counts.map((c) => `${c.status} ${c.n}`).join(", ") || "aucun"}.`,
      "Derniers prospects étudiés (id, nom, commune, activité, score, statut, e-mail connu) :",
      ...leads.map((l) => `${l.id} | ${l.name} | ${l.commune ?? ""} | ${nafLabel(l.naf)} | ${l.score ?? "?"} | ${l.status} | ${l.email ? "oui" : "non"}`),
    ].join("\n");
  }

  bot.catch(async (err) => {
    await app.repo.events.log("error", `Bot Telegram : ${err.message}`).catch(() => {});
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
