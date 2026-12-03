import { Cron } from "croner";
import type { App } from "../app.ts";
import type { JobName } from "../bot/index.ts";
import { collectLeads, collectTenders } from "./collect.ts";
import { enrichLeads } from "./enrich.ts";
import { triageLeads } from "./triage.ts";
import { sendDigest } from "./digest.ts";
import { checkInbox } from "./inbox.ts";

// Exécute une tâche en l'enregistrant dans `runs`. Une même tâche ne tourne jamais deux fois
// en parallèle (planning + commande Telegram au même moment).

const running = new Set<JobName>();

export function makeRunner(app: App) {
  return async function runJob(name: JobName, args: { leadIds?: number[] } = {}): Promise<Record<string, unknown>> {
    if (running.has(name)) throw new Error("cette tâche tourne déjà");
    running.add(name);
    try {
      return await track(app, name, async () => {
        switch (name) {
          case "collect": {
            const leads = await collectLeads(app);
            const tenders = await collectTenders(app).catch((e: unknown) => ({ tendersError: String(e) }));
            return { ...leads, ...tenders };
          }
          case "enrich": {
            // Le tri passe d'abord ; s'il échoue, l'analyse continue sur les prospects non triés
            const triage = args.leadIds?.length ? {} : await triageLeads(app).catch((e: unknown) => ({ triageError: String(e) }));
            return { ...triage, ...(await enrichLeads(app, { leadIds: args.leadIds })) };
          }
          case "digest":
            return sendDigest(app);
          case "inbox":
            return checkInbox(app);
        }
      });
    } finally {
      running.delete(name);
    }
  };
}

// Enregistre chaque exécution de tâche (début, fin, statistiques ou erreur)
async function track<T extends Record<string, unknown>>(app: App, job: string, fn: () => Promise<T>): Promise<T> {
  const id = await app.repo.runs.start(job);
  try {
    const stats = await fn();
    await app.repo.runs.succeed(id, stats);
    return stats;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await app.repo.runs.fail(id, message);
    await app.repo.events.log("error", `La tâche ${job} a échoué : ${message}`);
    throw err;
  }
}

export function schedule(app: App, runJob: ReturnType<typeof makeRunner>) {
  const plan: [JobName, string][] = [
    ["collect", app.config.CRON_COLLECT],
    ["enrich", app.config.CRON_ENRICH],
    ["digest", app.config.CRON_DIGEST],
    ["inbox", app.config.CRON_INBOX],
  ];
  return plan.map(
    ([name, pattern]) =>
      new Cron(pattern, { timezone: app.config.TZ_NAME, protect: true, name }, async () => {
        // La lecture des réponses continue même en pause : on ne veut rater ni un « stop » ni un client
        if (name !== "inbox" && (await app.repo.settings.get("paused", false))) return;
        await runJob(name).catch((err: unknown) => console.error(`[${name}]`, err));
      }),
  );
}
