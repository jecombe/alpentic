import { randomBytes } from "node:crypto";
import { Bot, InlineKeyboard, type Context, type NextFunction } from "grammy";
import type { App, Notifier } from "../app.ts";
import type { LeadRow, LeadStatus, SellerRow } from "../db/schema.ts";
import { sendApprovedDraft } from "../mail/send.ts";
import { chatSchema, chatSystem, rewriteSchema, rewriteSystem } from "../ai/prompts.ts";
import { nafLabel } from "../naf.ts";
import { statsLine } from "../text.ts";
import { availableList, draftCard, draftStatusLine, esc, leadCard, opportunityCard, portfolioList, topList } from "./format.ts";
import { makeAccess, type Right } from "./access.ts";
import { CLOSED, SALES_STAGES, STAGE, TAKEABLE, canView, canWork, isStage, may, type Actor, type SalesStage } from "../sales/domain.ts";
import { addNote, canResearch, changeStage, linkTelegram, loginLink, releaseLead, sellerActor, stopLead, takeLead } from "../sales/service.ts";
import { LOGIN_MINUTES } from "../sales/tokens.ts";

// Le bot parle dans une conversation principale (TELEGRAM_CHAT_ID : ta conversation privée ou ton
// groupe). Tout le monde y voit les messages, mais seuls toi (TELEGRAM_ADMIN_ID) et les membres
// à qui tu as donné un droit (TELEGRAM_USERS) peuvent agir. Tout envoi d'e-mail passe par deux appuis :
// « Envoyer », puis « Oui, envoyer à … ». Les actions proposées par l'IA attendent aussi ton feu vert.
//
// Les commerciaux (table sellers, gérés dans le tableau de bord) sont l'exception : une fois leur
// compte Telegram lié par un lien d'invitation, ils prennent des prospects dans le groupe et
// gèrent leur portefeuille en conversation privée avec le bot. Ils ne voient que leurs prospects
// et les prospects libres ; tout ce qui les concerne leur est répondu en privé.

export type JobName = "collect" | "enrich" | "digest" | "inbox";
export type RunJob = (name: JobName, args?: { leadIds?: number[] }) => Promise<Record<string, unknown>>;

type Ctx = Context & { seller?: SellerRow | null };

const HELP = `<b>Agent de prospection Alpentic</b>

Chaque nuit, je cherche de nouveaux prospects en Tarentaise, j'étudie leur présence en ligne et je prépare des e-mails. Le matin, je t'envoie les brouillons : rien ne part sans ton accord.

/resume : le point du jour et les brouillons à valider
/stats : les chiffres
/top : les meilleurs prospects en base (/top 20 pour en voir plus)
/brouillons : revoir tous les brouillons en attente, avec leurs boutons
/chercher : lancer une recherche de prospects maintenant
/etudier : étudier les prospects en attente
/pause, /reprendre : suspendre ou relancer les tâches automatiques

Les commerciaux s'ajoutent dans le tableau de bord, page Équipe.

Tu peux aussi m'écrire normalement : « montre-moi les restaurants de Tignes », « réécris le mail du prospect 12 en plus court »…`;

const sellerHelp = (s: SellerRow) => `<b>Salut ${esc(s.name)} !</b> Ici, tu gères tes prospects.

${s.rights.includes("prendre") ? "/dispo : les prospects libres, à prendre d'un appui\n" : ""}/mes : tes prospects en cours, par étape (/mes tout : avec les clos)
/fiche 12 : la fiche du prospect n° 12, avec ses boutons
/brouillons : les e-mails préparés pour tes prospects
/stats : tes chiffres
/connexion : un lien pour ouvrir ton espace sur le site (${LOGIN_MINUTES} min)

Sur chaque fiche : change l'étape (pas de réponse, à rappeler, RDV fixé, devis envoyé, signé…), ajoute une note après un appel, ou lâche le prospect. Jérémy voit tout en direct sur le tableau de bord.${s.rights.includes("prendre") ? "\n\nDans le groupe, le bouton 🙋 <b>Je prends</b> sous une carte te donne le prospect." : ""}`;

export const SELLER_COMMANDS = [
  { command: "mes", description: "Mes prospects, par étape" },
  { command: "dispo", description: "Les prospects libres à prendre" },
  { command: "fiche", description: "La fiche d'un prospect : /fiche 12" },
  { command: "brouillons", description: "Les e-mails préparés pour mes prospects" },
  { command: "stats", description: "Mes chiffres" },
  { command: "connexion", description: "Lien de connexion au site" },
  { command: "aide", description: "Ce que je sais faire" },
];

const cardKeyboard = (draftId: number, takeLeadId?: number) => {
  const kb = new InlineKeyboard().text("✅ Envoyer", `send:${draftId}`).text("✏️ Modifier", `edit:${draftId}`).row().text("⏭ Ignorer", `skip:${draftId}`);
  return takeLeadId ? kb.row().text("🙋 Je prends", `take:${takeLeadId}:${draftId}`) : kb;
};

// Boutons d'une fiche : pour celui qui la travaille, les étapes et les actions ; pour un commercial
// qui regarde un prospect libre, « Je prends »
function leadKeyboard(lead: LeadRow, actor: Actor, pendingDrafts: number) {
  const kb = new InlineKeyboard();
  if (!canWork(actor, lead) || lead.assigned_to === null) {
    if (actor.kind === "seller" && lead.assigned_to === null && may(actor, "prendre")) kb.text("🙋 Je prends", `take:${lead.id}`);
    return kb;
  }
  const stages = SALES_STAGES.filter((s) => s !== lead.stage);
  stages.forEach((s, i) => {
    kb.text(`${STAGE[s].emoji} ${STAGE[s].label}`, `stg:${lead.id}:${s}`);
    if (i % 2 === 1) kb.row();
  });
  kb.row().text("📝 Note", `note:${lead.id}`);
  if (pendingDrafts) kb.text(`✉️ E-mail${pendingDrafts > 1 ? "s" : ""}`, `mails:${lead.id}`);
  if (may(actor, "etude") && !["won", "do_not_contact"].includes(lead.status)) kb.text("🔎 Réétudier", `res:${lead.id}`);
  kb.row().text("⛔ Ne plus contacter", `stop:${lead.id}`).text("↩️ Lâcher", `rel:${lead.id}`);
  return kb;
}

type PendingAction = { type: string; leadId: number | null; instruction: string | null; label: string };
const html = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true } };

export function createBot(app: App, runJob: RunJob, opts: { botInfo?: Bot["botInfo"] } = {}) {
  const bot = new Bot<Ctx>(app.config.TELEGRAM_BOT_TOKEN, opts.botInfo ? { botInfo: opts.botInfo } : {});
  const chatId = app.config.TELEGRAM_CHAT_ID;
  const access = makeAccess(app.config.TELEGRAM_ADMIN_ID ?? chatId, app.config.TELEGRAM_USERS);
  const dashboard = app.config.PUBLIC_URL.startsWith("https://") ? app.config.PUBLIC_URL : undefined;
  const pendingEdit = new Map<number, number>(); // personne → brouillon en cours de modification
  const pendingNote = new Map<number, number>(); // personne → prospect à annoter
  const pendingActions = new Map<string, PendingAction>();

  const loadDraft = (id: number) => app.repo.drafts.withLead(id);
  const sellerName = async (id: number | null) => (id === null ? null : ((await app.repo.sellers.byId(id))?.name ?? null));

  // Carte d'un brouillon. Dans la conversation principale, on retient le message (pour ne pas la
  // reproposer au résumé, et retirer ses boutons après une réécriture) ; en privé, non.
  async function sendDraftCard(target: number, draftId: number, opts: { buttons: boolean }) {
    const found = await loadDraft(draftId);
    if (!found || found.draft.status !== "pending") return;
    const { lead, draft } = found;
    const assignee = await sellerName(lead.assigned_to);
    const takeable = lead.assigned_to === null && TAKEABLE.includes(lead.status);
    const msg = await bot.api.sendMessage(target, draftCard(lead, draft, { dashboardUrl: dashboard, assignee }), {
      ...html,
      ...(opts.buttons ? { reply_markup: cardKeyboard(draftId, target === chatId && takeable ? lead.id : undefined) } : {}),
    });
    if (target === chatId) await app.repo.drafts.setTelegramMessage(draftId, msg.message_id);
  }

  // ── Ce que les tâches envoient ──────────────────────────────────────────────
  const raw: Notifier = {
    async text(text) {
      await bot.api.sendMessage(chatId, text, html);
    },
    async draftCard(draftId) {
      await sendDraftCard(chatId, draftId, { buttons: true });
    },
    async opportunity(id) {
      const o = await app.repo.opportunities.byId(id);
      if (!o) return;
      await bot.api.sendMessage(chatId, opportunityCard(o), {
        ...html,
        reply_markup: new InlineKeyboard().text("👍 Intéressant", `opp:yes:${id}`).text("👎 Pas pour moi", `opp:no:${id}`),
      });
    },
    async direct(to, text) {
      await bot.api.sendMessage(to, text, html);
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
    direct: guard("message privé", raw.direct),
  };

  // Lance une tâche sans bloquer le bot, et rend compte à la fin
  const background = (ctx: Context, name: JobName, label: string, args?: { leadIds?: number[] }) => {
    void ctx.reply(`${label}… je te dis quand c'est fini.`);
    runJob(name, args)
      .then((stats) => notifier.text(`✔️ ${esc(label)} terminé : ${esc(statsLine(stats))}`))
      .catch((err) => notifier.text(`⚠️ ${esc(label)} a échoué : ${esc(err instanceof Error ? err.message : String(err))}`));
  };

  // ── Sécurité : la conversation principale, ou un commercial actif en privé ──
  bot.use(async (ctx, next) => {
    const fromId = ctx.from?.id;
    const found = fromId !== undefined && fromId !== access.adminId ? await app.repo.sellers.byTelegram(fromId) : null;
    ctx.seller = found?.active ? found : null;
    if (ctx.seller && (!ctx.seller.last_seen_at || Date.now() - +ctx.seller.last_seen_at > 5 * 60_000)) await app.repo.sellers.seen(ctx.seller.id);

    const chat = ctx.chat ?? ctx.callbackQuery?.message?.chat;
    if (chat?.id === chatId) return next();
    if (chat?.type === "private" && ctx.seller) return next();

    // Lien d'invitation : https://t.me/<bot>?start=<jeton>, ouvert en privé
    const text = ctx.message?.text ?? "";
    const payload = /^\/start(?:@\w+)?\s+(\S+)$/.exec(text)?.[1];
    if (chat?.type === "private" && payload && ctx.from) return void (await welcome(ctx, payload));
    if (text.startsWith("/start")) await ctx.reply(`Accès refusé. Identifiant de cette conversation : ${ctx.chat?.id}`);
    else if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: "Accès refusé." });
  });

  async function welcome(ctx: Ctx, token: string) {
    const r = await linkTelegram(app, token, { id: ctx.from!.id, username: ctx.from!.username });
    if (!r.ok) return void (await ctx.reply(r.error));
    await ctx.reply(sellerHelp(r.seller), { parse_mode: "HTML" });
    await bot.api.setMyCommands(SELLER_COMMANDS, { scope: { type: "chat", chat_id: ctx.from!.id } }).catch(() => {});
    await notifier.text(`👋 <b>${esc(r.seller.name)}</b> a rejoint l'équipe commerciale.`);
  }

  const isAdmin = (ctx: Ctx) => access.can(ctx.from?.id, "admin");
  // Un commercial agit en son nom ; l'admin a tous les droits ; les autres n'ont pas d'identité commerciale
  const actorOf = (ctx: Ctx): Actor | null => (isAdmin(ctx) ? { kind: "admin" } : ctx.seller ? sellerActor(ctx.seller) : null);
  // Tout ce qui concerne un commercial lui est répondu en privé, même s'il écrit dans le groupe
  const toSeller = (ctx: Ctx, text: string, extra: Record<string, unknown> = {}) => bot.api.sendMessage(ctx.seller!.telegram_id!, text, { ...html, ...extra });
  const sellerOnly = (ctx: Ctx) => Boolean(ctx.seller) && !isAdmin(ctx);

  // Sans le droit, une commande ou un message est ignoré ; un bouton répond « lecture seule »
  const need = (right: Right) => async (ctx: Ctx, next: NextFunction) => {
    if (access.can(ctx.from?.id, right)) return next();
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: "Lecture seule : tu n'as pas le droit de faire ça." });
  };

  bot.command(["start", "aide", "help"], async (ctx) => {
    if (sellerOnly(ctx)) return void (await toSeller(ctx, sellerHelp(ctx.seller!)));
    await ctx.reply(isAdmin(ctx) ? HELP : `${HELP}\n\n<i>Tu es en lecture seule${ctx.from ? ` (ton identifiant : ${ctx.from.id})` : ""}.</i>`, { parse_mode: "HTML" });
  });

  bot.command("stats", async (ctx, next) => {
    if (!sellerOnly(ctx)) return next();
    const counts = await app.repo.sales.countsByStage(ctx.seller!.id);
    const by = Object.fromEntries(counts.map((c) => [c.stage ?? "", c.n])) as Record<string, number>;
    const open = counts.filter((c) => !c.stage || !CLOSED.has(c.stage)).reduce((a, c) => a + c.n, 0);
    const lines = SALES_STAGES.filter((s) => by[s]).map((s) => `${STAGE[s].emoji} ${STAGE[s].label} : ${by[s]}`);
    await toSeller(ctx, [`<b>Tes chiffres</b>`, `${open} prospect${open > 1 ? "s" : ""} en cours`, "", ...(lines.length ? lines : ["Rien pour l'instant. /dispo pour commencer."])].join("\n"));
  });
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
      html,
    );
  });

  bot.command("top", need("stats"), async (ctx) => {
    const n = Math.min(Math.max(Number.parseInt(ctx.match, 10) || 10, 1), 25);
    const leads = await app.repo.leads.top(n);
    await ctx.reply(topList(leads, { dashboardUrl: dashboard }), html);
  });

  bot.command("brouillons", async (ctx, next) => {
    if (!sellerOnly(ctx)) return next();
    const s = ctx.seller!;
    const pending = await app.repo.sales.pendingDrafts(s.id, 10);
    if (!pending.length) return void (await toSeller(ctx, "Aucun e-mail préparé pour tes prospects."));
    await toSeller(ctx, `${pending.length} e-mail${pending.length > 1 ? "s" : ""} préparé${pending.length > 1 ? "s" : ""} pour tes prospects${s.rights.includes("envoyer") ? "" : " (seul Jérémy peut les envoyer)"} :`);
    for (const d of pending) await sendDraftCard(s.telegram_id!, d.id, { buttons: s.rights.includes("envoyer") });
  });
  bot.command("brouillons", need("stats"), async (ctx) => {
    const pending = await app.repo.drafts.allPending(15);
    if (!pending.length) return void (await ctx.reply("Aucun brouillon en attente. /top pour voir les meilleurs prospects."));
    await ctx.reply(`${pending.length} brouillon${pending.length > 1 ? "s" : ""} en attente, du meilleur prospect au moins bon :`);
    for (const d of pending) await notifier.draftCard(d.id);
  });

  // ── Commandes des commerciaux ───────────────────────────────────────────────
  bot.command("mes", async (ctx) => {
    if (!ctx.seller) return;
    const withClosed = /tout/i.test(ctx.match);
    const leads = await app.repo.sales.portfolio(ctx.seller.id, { withClosed });
    const kb = new InlineKeyboard();
    leads.slice(0, 30).forEach((l) => kb.text(`${l.stage ? STAGE[l.stage].emoji : "•"} ${l.name.slice(0, 40)}`, `card:${l.id}`).row());
    await toSeller(ctx, portfolioList(leads, { withClosed }), leads.length ? { reply_markup: kb } : {});
  });

  bot.command("dispo", async (ctx) => {
    if (!ctx.seller) return;
    if (!ctx.seller.rights.includes("prendre")) return void (await toSeller(ctx, "Jérémy te confie tes prospects directement : /mes pour les voir."));
    const leads = await app.repo.sales.available(10);
    const kb = new InlineKeyboard();
    leads.forEach((l) => kb.text(`🙋 ${l.name.slice(0, 34)} · ${l.score ?? "?"}`, `take:${l.id}`).row());
    await toSeller(ctx, availableList(leads), leads.length ? { reply_markup: kb } : {});
  });

  bot.command("fiche", async (ctx) => {
    const actor = actorOf(ctx);
    if (!actor) return;
    const id = Number.parseInt(ctx.match.replace(/\D/g, ""), 10);
    if (!Number.isInteger(id)) return void (await ctx.reply("Donne le numéro du prospect : /fiche 12"));
    await showLead(ctx, actor, id, "send");
  });

  bot.command("connexion", async (ctx) => {
    if (!sellerOnly(ctx)) return;
    // Le lien ne part jamais dans le groupe : toujours en privé, sans aperçu (qui l'ouvrirait)
    const url = await loginLink(app, ctx.seller!);
    await toSeller(ctx, `Ton lien de connexion, valable ${LOGIN_MINUTES} minutes et une seule fois :\n${esc(url)}\n\nNe le transmets à personne.`);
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

  // Fiche d'un prospect : envoyée (commande) ou mise à jour à la place du message (bouton)
  async function showLead(ctx: Ctx, actor: Actor, leadId: number, how: "send" | "edit") {
    const lead = await app.repo.leads.byId(leadId);
    if (!lead || !canView(actor, lead)) {
      const msg = "Ce prospect n'est pas dans ton portefeuille.";
      return void (ctx.callbackQuery ? await ctx.answerCallbackQuery({ text: msg }) : await ctx.reply(msg));
    }
    const [notes, drafts, assignee] = await Promise.all([app.repo.events.notes(leadId, 3), app.repo.drafts.forLead(leadId), sellerName(lead.assigned_to)]);
    const pending = drafts.filter((d) => d.status === "pending").length;
    const text = leadCard(lead, { assignee, notes, pendingDrafts: pending, dashboardUrl: dashboard });
    const reply_markup = leadKeyboard(lead, actor, pending);
    if (how === "edit") return void (await ctx.editMessageText(text, { ...html, reply_markup }).catch(() => {}));
    const target = ctx.seller && !isAdmin(ctx) ? ctx.seller.telegram_id! : ctx.chat!.id;
    await bot.api.sendMessage(target, text, { ...html, reply_markup });
  }

  // ── Boutons des commerciaux ─────────────────────────────────────────────────
  bot.callbackQuery(/^take:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!ctx.seller) {
      const text = isAdmin(ctx) ? "Seuls les commerciaux prennent des prospects. Attribue-le depuis le tableau de bord." : "Lecture seule : tu n'as pas le droit de faire ça.";
      return void (await ctx.answerCallbackQuery({ text, show_alert: isAdmin(ctx) }));
    }
    const leadId = Number(ctx.match[1]);
    const r = await takeLead(app, ctx.seller, leadId);
    if (!r.ok) return void (await ctx.answerCallbackQuery({ text: r.error }));
    await ctx.answerCallbackQuery({ text: "C'est à toi ! Sa fiche t'attend en privé." });
    // Sous une carte de brouillon : le bouton « Je prends » disparaît, l'envoi reste possible pour Jérémy
    if (ctx.match[2]) await ctx.editMessageReplyMarkup({ reply_markup: cardKeyboard(Number(ctx.match[2])) }).catch(() => {});
    await showLead(ctx, sellerActor(ctx.seller), leadId, "send");
  });

  bot.callbackQuery(/^card:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    if (!actor) return void (await ctx.answerCallbackQuery({ text: "Lecture seule." }));
    await ctx.answerCallbackQuery();
    await showLead(ctx, actor, Number(ctx.match[1]), "send");
  });

  bot.callbackQuery(/^stg:(\d+):(\w+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    const stage = ctx.match[2];
    if (!actor || !isStage(stage)) return void (await ctx.answerCallbackQuery({ text: "Lecture seule." }));
    const r = await changeStage(app, actor, Number(ctx.match[1]), stage as SalesStage);
    if (!r.ok) return void (await ctx.answerCallbackQuery({ text: r.error }));
    await ctx.answerCallbackQuery({ text: `${STAGE[stage].emoji} ${STAGE[stage].label}` });
    await showLead(ctx, actor, r.lead.id, "edit");
  });

  bot.callbackQuery(/^note:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    const lead = await app.repo.leads.byId(Number(ctx.match[1]));
    if (!actor || !lead || !canWork(actor, lead)) return void (await ctx.answerCallbackQuery({ text: "Ce prospect n'est pas dans ton portefeuille." }));
    pendingNote.set(ctx.from.id, lead.id);
    await ctx.answerCallbackQuery();
    await ctx.reply(`Ta note pour <b>${esc(lead.name)}</b> ?`, {
      parse_mode: "HTML",
      reply_markup: { force_reply: true, input_field_placeholder: "ex. rappeler jeudi, voir avec la gérante" },
    });
  });

  bot.callbackQuery(/^mails:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    const lead = await app.repo.leads.byId(Number(ctx.match[1]));
    if (!actor || !lead || !canWork(actor, lead)) return void (await ctx.answerCallbackQuery({ text: "Ce prospect n'est pas dans ton portefeuille." }));
    await ctx.answerCallbackQuery();
    const pending = (await app.repo.drafts.forLead(lead.id)).filter((d) => d.status === "pending");
    for (const d of pending) await sendDraftCard(ctx.chat!.id, d.id, { buttons: may(actor, "envoyer") });
  });

  bot.callbackQuery(/^res:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    const lead = await app.repo.leads.byId(Number(ctx.match[1]));
    const refusal = actor ? await canResearch(actor, lead) : "Lecture seule.";
    if (refusal) return void (await ctx.answerCallbackQuery({ text: refusal }));
    await ctx.answerCallbackQuery();
    await app.repo.leads.resetForResearch(lead!.id);
    await app.repo.events.log("lead.status", `Nouvelle étude demandée par ${actor!.kind === "admin" ? "Jérémy" : actor!.name}`, { leadId: lead!.id, ...(actor!.kind === "seller" ? { sellerId: actor!.id } : {}) });
    background(ctx, "enrich", `Nouvelle étude de ${lead!.name}`, { leadIds: [lead!.id] });
  });

  bot.callbackQuery(/^stop:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    const lead = await app.repo.leads.byId(Number(ctx.match[1]));
    if (!actor || !lead || !canWork(actor, lead)) return void (await ctx.answerCallbackQuery({ text: "Ce prospect n'est pas dans ton portefeuille." }));
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup({
      reply_markup: new InlineKeyboard().text("Oui, ne plus jamais le contacter", `stopok:${lead.id}`).row().text("Annuler", `card:${lead.id}`),
    });
  });

  bot.callbackQuery(/^stopok:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    if (!actor) return void (await ctx.answerCallbackQuery({ text: "Lecture seule." }));
    const r = await stopLead(app, actor, Number(ctx.match[1]));
    if (!r.ok) return void (await ctx.answerCallbackQuery({ text: r.error }));
    await ctx.answerCallbackQuery({ text: "Noté : plus aucun contact." });
    await showLead(ctx, actor, r.lead.id, "edit");
  });

  bot.callbackQuery(/^rel:(\d+)$/, async (ctx) => {
    const actor = actorOf(ctx);
    if (!actor) return void (await ctx.answerCallbackQuery({ text: "Lecture seule." }));
    const r = await releaseLead(app, actor, Number(ctx.match[1]));
    if (!r.ok) return void (await ctx.answerCallbackQuery({ text: r.error }));
    await ctx.answerCallbackQuery({ text: "Lâché : il redevient libre." });
    await ctx.editMessageText(`↩️ <b>${esc(r.lead.name)}</b> redevient libre.`, { parse_mode: "HTML" }).catch(() => {});
  });

  // ── Boutons des cartes de brouillon ─────────────────────────────────────────
  // Permis aux personnes qui ont le droit « drafts », et à un commercial autorisé à envoyer, pour ses prospects
  const mayHandleDraft = (ctx: Ctx, lead: LeadRow) =>
    access.can(ctx.from?.id, "drafts") || Boolean(ctx.seller && ctx.seller.rights.includes("envoyer") && lead.assigned_to === ctx.seller.id);

  // Charge le brouillon et vérifie le droit ; sinon répond au bouton et renvoie null
  async function draftFor(ctx: Ctx, id: number) {
    const found = await loadDraft(id);
    if (found && !mayHandleDraft(ctx, found.lead)) {
      await ctx.answerCallbackQuery({ text: "Lecture seule : tu n'as pas le droit de faire ça." });
      return null;
    }
    if (!found && !access.can(ctx.from?.id, "drafts") && !ctx.seller) {
      await ctx.answerCallbackQuery({ text: "Lecture seule : tu n'as pas le droit de faire ça." });
      return null;
    }
    return found ?? "missing";
  }

  const cardOptions = async (ctx: Ctx, draftId: number) => {
    const found = await loadDraft(draftId);
    const takeable = found && found.lead.assigned_to === null && TAKEABLE.includes(found.lead.status) && ctx.chat?.id === chatId;
    return cardKeyboard(draftId, takeable ? found.lead.id : undefined);
  };

  bot.callbackQuery(/^send:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await draftFor(ctx, id);
    if (!found) return;
    if (found === "missing" || found.draft.status !== "pending") return void (await ctx.answerCallbackQuery("Ce brouillon n'est plus en attente."));
    await ctx.editMessageReplyMarkup({
      reply_markup: new InlineKeyboard().text(`Oui, envoyer à ${found.lead.email}`, `sendok:${id}`).row().text("Annuler", `back:${id}`),
    });
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^back:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    if (!(await draftFor(ctx, id))) return;
    await ctx.editMessageReplyMarkup({ reply_markup: await cardOptions(ctx, id) });
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^sendok:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const before = await draftFor(ctx, id);
    if (!before) return;
    await ctx.answerCallbackQuery("Envoi…");
    await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
    const result = await sendApprovedDraft(app, id);
    const found = await loadDraft(id);
    if (!found) return;
    if (result.ok && ctx.seller && !isAdmin(ctx)) {
      await app.repo.events.log("draft.approved", `${ctx.seller.name} a envoyé l'e-mail à ${found.lead.name}`, { leadId: found.lead.id, sellerId: ctx.seller.id });
    }
    const status = result.ok ? draftStatusLine({ status: "sent" }, `à ${result.to}`) : `⚠️ Pas envoyé : ${result.reason}`;
    await ctx.editMessageText(`${draftCard(found.lead, found.draft, { dashboardUrl: dashboard })}\n\n<b>${esc(status)}</b>`, {
      ...html,
      reply_markup: result.ok ? { inline_keyboard: [] } : await cardOptions(ctx, id),
    });
  });

  bot.callbackQuery(/^skip:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await draftFor(ctx, id);
    if (!found) return;
    if (found === "missing" || found.draft.status !== "pending") return void (await ctx.answerCallbackQuery("Déjà traité."));
    await app.repo.drafts.reject(id);
    // Un prospect suivi par un commercial reste dans son portefeuille : seul l'e-mail est écarté
    if (found.draft.kind === "first" && found.lead.assigned_to === null) await app.repo.leads.setStatus(found.lead.id, "discarded");
    await app.repo.events.log("draft.rejected", `Brouillon ignoré pour ${found.lead.name}`, { leadId: found.lead.id, ...(ctx.seller ? { sellerId: ctx.seller.id } : {}) });
    await ctx.editMessageText(`${draftCard(found.lead, found.draft)}\n\n<b>⏭ Ignoré</b>`, html);
    await ctx.answerCallbackQuery("Ignoré");
  });

  bot.callbackQuery(/^edit:(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const found = await draftFor(ctx, id);
    if (!found) return;
    if (found === "missing" || found.draft.status !== "pending") return void (await ctx.answerCallbackQuery("Ce brouillon n'est plus en attente."));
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
    const noting = pendingNote.get(ctx.from.id);
    if (noting !== undefined) {
      pendingNote.delete(ctx.from.id);
      const actor = actorOf(ctx);
      if (!actor) return;
      const r = await addNote(app, actor, noting, ctx.message.text);
      if (!r.ok) return void (await ctx.reply(r.error));
      return showLead(ctx, actor, noting, "send");
    }
    const editing = pendingEdit.get(ctx.from.id);
    if (editing !== undefined) {
      pendingEdit.delete(ctx.from.id);
      const found = await loadDraft(editing);
      if (found && mayHandleDraft(ctx, found.lead)) return rewriteDraft(ctx, editing, ctx.message.text);
      return;
    }
    // La discussion libre peut tout déclencher (avec confirmation) : réservée à l'admin
    if (!isAdmin(ctx)) {
      if (ctx.seller && ctx.chat.type === "private") await ctx.reply("Je ne comprends que les commandes et les boutons. /aide pour la liste.");
      return;
    }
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

  async function rewriteDraft(ctx: Ctx, draftId: number, instruction: string) {
    const found = await loadDraft(draftId);
    if (!found || found.draft.status !== "pending") return void (await ctx.reply("Ce brouillon n'est plus en attente."));
    const who = ctx.seller && !isAdmin(ctx) ? ctx.seller.name : "Jérémy";
    await ctx.replyWithChatAction("typing");
    try {
      const { data } = await app.ai({
        system: rewriteSystem,
        model: app.config.WRITING_MODEL,
        prompt: `Prospect : ${found.lead.name} (${nafLabel(found.lead.naf)}, ${found.lead.commune}).\nE-mail actuel :\nObjet : ${found.draft.subject}\n\n${found.draft.body}\n\nConsigne de ${who} : ${instruction}`,
        schema: rewriteSchema,
      });
      await app.repo.drafts.rewrite(draftId, data.subject, data.body);
      await app.repo.events.log("draft.edited", `Brouillon modifié pour ${found.lead.name} par ${who} : « ${instruction.slice(0, 80)} »`, {
        leadId: found.lead.id,
        ...(ctx.seller && !isAdmin(ctx) ? { sellerId: ctx.seller.id } : {}),
      });
      // L'ancienne carte du groupe perd ses boutons, la nouvelle version arrive là où on l'a demandée
      if (found.draft.telegram_message_id) {
        await bot.api.editMessageReplyMarkup(chatId, found.draft.telegram_message_id, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
      }
      if (ctx.chat?.id === chatId) await notifier.draftCard(draftId);
      else await sendDraftCard(ctx.chat!.id, draftId, { buttons: true });
    } catch (err) {
      await ctx.reply(`Réécriture impossible : ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function executeAction(ctx: Ctx, a: PendingAction) {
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
