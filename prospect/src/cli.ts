import type { App } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb, migrate } from "./db/index.ts";
import { makeRepo } from "./db/repo.ts";
import { askClaude } from "./ai/claude.ts";
import { smtpMailer } from "./mail/send.ts";
import { createBot, type JobName } from "./bot/index.ts";
import { makeRunner } from "./jobs/runner.ts";
import { triageLeads } from "./jobs/triage.ts";

// Lancer une tâche à la main : npm run job -- collect | enrich | digest | inbox | triage [n] | migrate
// (dans le conteneur : docker compose exec prospect node src/cli.ts enrich)

const name = process.argv[2];
const jobs = ["collect", "enrich", "digest", "inbox"];
if (!name || ![...jobs, "migrate", "triage"].includes(name)) {
  console.error(`Usage : node src/cli.ts <${[...jobs, "triage", "migrate"].join("|")}> [ids de prospects pour enrich | nombre pour triage]`);
  process.exit(1);
}

const config = loadConfig();
const { db, close } = createDb(config.DATABASE_URL);
try {
  const applied = await migrate(db);
  if (name === "migrate") {
    console.log(applied.length ? `Appliquées : ${applied.join(", ")}` : "Base déjà à jour");
  } else {
    const app: App = {
      repo: makeRepo(db),
      config,
      ai: (req) => askClaude({ bin: config.CLAUDE_BIN, model: config.WRITING_MODEL, timeoutMs: config.CLAUDE_TIMEOUT_MS }, req),
      mailer: smtpMailer(config),
      notify: { text: async () => {}, draftCard: async () => {}, opportunity: async () => {}, direct: async () => {} },
    };
    app.notify = createBot(app, async () => ({})).notifier;
    const leadIds = process.argv.slice(3).map(Number).filter(Number.isInteger);
    const stats =
      name === "triage"
        ? await triageLeads(app, { limit: leadIds[0] })
        : await makeRunner(app)(name as JobName, { leadIds });
    console.log(JSON.stringify(stats, null, 2));
  }
} finally {
  await close();
}
