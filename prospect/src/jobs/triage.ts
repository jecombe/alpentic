import type { App } from "../app.ts";
import { nafLabel } from "../naf.ts";
import { triageSchema, triageSystem } from "../ai/prompts.ts";
import { isLimitError } from "./limit.ts";

// Tri rapide avant l'analyse complète : un modèle léger note chaque société sur son seul nom et
// son activité, sans recherche web, par lots. Les sociétés sans intérêt (SCI, holdings,
// particuliers qui louent un logement…) sont écartées avant de coûter une analyse.

const BATCH = 60;

export async function triageLeads(app: App, opts: { limit?: number } = {}) {
  const limit = opts.limit ?? app.config.TRIAGE_PER_RUN;
  const todo = await app.repo.leads.toTriage(limit);
  const stats: { triaged: number; kept: number; dropped: number; triageFailed: number; limit?: string } = { triaged: 0, kept: 0, dropped: 0, triageFailed: 0 };

  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    try {
      const { data } = await app.ai({
        system: triageSystem,
        model: app.config.LIGHT_MODEL,
        schema: triageSchema,
        prompt: batch
          .map((l) => `${l.id} | ${l.name} | société : ${l.legal_name ?? "?"} | ${nafLabel(l.naf)} | ${l.commune ?? ""} | ouvert le ${l.opened_on ? l.opened_on.toISOString().slice(0, 10) : "?"}`)
          .join("\n"),
      });
      // On n'accepte que des notes sur des prospects du lot (l'IA pourrait inventer un id)
      const ids = new Set(batch.map((l) => l.id));
      const notes = data.items.filter((it) => ids.has(it.id));
      for (const it of notes) {
        const drop = it.score < app.config.TRIAGE_MIN_SCORE;
        await app.repo.leads.applyTriage(it.id, it.score, it.reason, drop);
        stats.triaged++;
        if (drop) stats.dropped++;
        else stats.kept++;
      }
    } catch (err) {
      stats.triageFailed += batch.length;
      await app.repo.events.log("error", `Tri impossible pour un lot de ${batch.length} : ${err instanceof Error ? err.message : String(err)}`);
      // Abonnement à sa limite : on s'arrête, l'agent se mettra en pause et préviendra
      if (isLimitError(String(err))) {
        stats.limit = err instanceof Error ? err.message : String(err);
        break;
      }
    }
  }

  if (stats.triaged) {
    await app.repo.events.log("lead.discarded", `Tri : ${stats.triaged} sociétés notées, ${stats.kept} gardées pour l'analyse, ${stats.dropped} écartées`, { data: stats });
  }
  return stats;
}
