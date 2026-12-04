import { serve } from "@hono/node-server";
import type { App } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb, migrate } from "./db/index.ts";
import { makeRepo } from "./db/repo.ts";
import { askClaude } from "./ai/claude.ts";
import { smtpMailer } from "./mail/send.ts";
import { SELLER_COMMANDS, createBot } from "./bot/index.ts";
import { makeRunner, schedule } from "./jobs/runner.ts";
import { createServer } from "./web/server.ts";

// Un seul processus : base de données, bot Telegram, planning des tâches, tableau de bord.

const config = loadConfig();
const { db, close } = createDb(config.DATABASE_URL);
const applied = await migrate(db);
if (applied.length) console.log(`Migrations appliquées : ${applied.join(", ")}`);

const claude = { bin: config.CLAUDE_BIN, model: config.WRITING_MODEL, timeoutMs: config.CLAUDE_TIMEOUT_MS };
const app: App = {
  repo: makeRepo(db),
  config,
  ai: (req) => askClaude(claude, req),
  mailer: smtpMailer(config),
  notify: { text: async () => {}, draftCard: async () => {}, opportunity: async () => {}, direct: async () => {} },
};

const runJob = makeRunner(app);
const { bot, notifier } = createBot(app, runJob);
app.notify = notifier;

const crons = schedule(app, runJob);
// Le nom du bot sert aux liens d'invitation des commerciaux (t.me/<bot>?start=…)
const botUsername = () => (bot.isInited() ? bot.botInfo.username : undefined);
const server = serve({ fetch: createServer(app, { botUsername }).fetch, port: config.PORT });
console.log(`Tableau de bord sur le port ${config.PORT}`);

// Telegram indisponible ou jeton refusé : le tableau de bord reste en ligne et l'erreur est journalisée
const telegramDown = async (err: unknown) => {
  const message = `Telegram injoignable : ${err instanceof Error ? err.message : String(err)}`;
  console.error(message);
  await app.repo.events.log("error", message).catch(() => {});
};
try {
  await bot.api.setMyCommands([
    { command: "resume", description: "Le point du jour et les brouillons à valider" },
    { command: "stats", description: "Les chiffres de la prospection" },
    { command: "chercher", description: "Chercher de nouveaux prospects maintenant" },
    { command: "etudier", description: "Étudier les prospects en attente" },
    { command: "pause", description: "Suspendre les tâches automatiques" },
    { command: "reprendre", description: "Reprendre les tâches automatiques" },
    { command: "aide", description: "Ce que je sais faire" },
  ]);
  await bot.init();
  // Les commerciaux déjà liés retrouvent leurs commandes à eux dans leur conversation privée
  for (const s of await app.repo.sellers.all()) {
    if (s.active && s.telegram_id) await bot.api.setMyCommands(SELLER_COMMANDS, { scope: { type: "chat", chat_id: s.telegram_id } }).catch(() => {});
  }
  bot.start({ onStart: (me) => console.log(`Bot Telegram connecté : @${me.username}`) }).catch(telegramDown);
} catch (err) {
  await telegramDown(err);
}
if (!app.mailer.ready) console.warn("SMTP non configuré : les brouillons sont préparés mais aucun envoi n'est possible.");

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} reçu, arrêt propre…`);
  crons.forEach((c) => c.stop());
  await bot.stop().catch(() => {});
  server.close();
  await close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
