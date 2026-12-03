import type { App } from "../app.ts";
import { logEvent } from "../db/index.ts";
import { nafLabel } from "../naf.ts";
import { triageSchema, triageSystem } from "../ai/prompts.ts";

// Tri rapide avant l'analyse complète : un modèle léger note chaque société sur son seul nom et
// son activité, sans recherche web, par lots. Les sociétés sans intérêt (SCI, holdings,
// particuliers qui louent un logement…) sont écartées avant de coûter une analyse.

const BATCH = 60;

type Row = { id: number; name: string; legal_name: string | null; naf: string | null; commune: string | null; opened_on: Date | null };

export async function triageLeads(app: App, opts: { limit?: number } = {}) {
  const limit = opts.limit ?? app.config.TRIAGE_PER_RUN;
  const todo = await app.sql<Row[]>`
    SELECT id, name, legal_name, naf, commune, opened_on FROM leads
    WHERE status = 'new' AND triaged_at IS NULL
    ORDER BY opened_on DESC NULLS LAST, id
    LIMIT ${limit}
  `;
  const stats = { triaged: 0, kept: 0, dropped: 0, triageFailed: 0 };

  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    try {
      const { data } = await app.ai({
        system: triageSystem,
        model: app.config.TRIAGE_MODEL,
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
        await app.sql`
          UPDATE leads SET
            triage = ${it.score}, triage_reason = ${it.reason}, triaged_at = now(), updated_at = now(),
            status = ${drop ? "discarded" : "new"},
            audit = CASE WHEN ${drop}::boolean THEN audit || ${app.sql.json({ discard_reason: `Écarté au tri : ${it.reason}` })} ELSE audit END
          WHERE id = ${it.id} AND status = 'new'
        `;
        stats.triaged++;
        if (drop) stats.dropped++;
        else stats.kept++;
      }
    } catch (err) {
      stats.triageFailed += batch.length;
      await logEvent(app.sql, "error", `Tri impossible pour un lot de ${batch.length} : ${err instanceof Error ? err.message : String(err)}`);
      if (/limit|quota|rate/i.test(String(err))) break;
    }
  }

  if (stats.triaged) {
    await logEvent(app.sql, "lead.discarded", `Tri : ${stats.triaged} sociétés notées, ${stats.kept} gardées pour l'analyse, ${stats.dropped} écartées`, { data: stats });
  }
  return stats;
}
