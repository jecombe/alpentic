import type { App } from "../app.ts";
import { logEvent } from "../db/index.ts";
import { fetchCommune, type Establishment } from "../sources/sirene.ts";
import { fetchTenders } from "../sources/boamp.ts";
import { tendersSchema, tendersSystem } from "../ai/prompts.ts";

// Collecte nocturne : nouveaux établissements dans l'annuaire, nouveaux appels d'offres.

export async function insertEstablishments(app: App, list: Establishment[]) {
  // Une seule ligne par société (SIREN = 9 premiers chiffres du SIRET)
  const unique = [...new Map(list.map((e) => [e.siret.slice(0, 9), e])).values()];
  if (!unique.length) return [] as { id: number; name: string }[];
  const rows = unique.map((e) => ({
    siret: e.siret,
    name: e.name,
    legal_name: e.legalName,
    naf: e.naf,
    commune_code: e.communeCode,
    commune: e.commune,
    address: e.address,
    opened_on: e.openedOn,
    source: "sirene",
  }));
  return app.sql<{ id: number; name: string }[]>`
    INSERT INTO leads ${app.sql(rows)}
    ON CONFLICT DO NOTHING
    RETURNING id, name
  `;
}

export async function collectLeads(app: App, fetchImpl?: typeof fetch) {
  let found = 0;
  let added = 0;
  const failures: string[] = [];
  for (const code of app.config.COMMUNES) {
    try {
      const list = await fetchCommune(code, app.config.NAF_CODES, { fetchImpl });
      found += list.length;
      const inserted = await insertEstablishments(app, list);
      added += inserted.length;
      if (inserted.length) {
        const commune = list[0]?.commune ?? code;
        await logEvent(app.sql, "lead.new", `${inserted.length} nouveaux prospects à ${commune}`, {
          data: { commune, ids: inserted.map((r) => r.id), names: inserted.slice(0, 12).map((r) => r.name) },
        });
      }
    } catch (err) {
      failures.push(`${code} : ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failures.length === app.config.COMMUNES.length) throw new Error(`Annuaire injoignable. ${failures[0]}`);
  await logEvent(app.sql, "collect", `Annuaire parcouru : ${found} établissements, ${added} nouveaux`, { data: { found, added, failures } });
  return { found, added, failures: failures.length };
}

export async function collectTenders(app: App, fetchImpl?: typeof fetch) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const tenders = await fetchTenders({ since, fetchImpl });
  let fresh = 0;
  for (const t of tenders) {
    const inserted = await app.sql`
      INSERT INTO opportunities (source, external_id, title, buyer, url, deadline, raw)
      VALUES ('boamp', ${t.externalId}, ${t.title}, ${t.buyer}, ${t.url}, ${t.deadline}, ${app.sql.json(t)})
      ON CONFLICT (source, external_id) DO NOTHING
      RETURNING id
    `;
    fresh += inserted.length;
  }

  // Tous les avis pas encore notés, y compris ceux d'une nuit où l'IA n'a pas répondu
  const todo = await app.sql<{ id: number; external_id: string; title: string; buyer: string | null }[]>`
    SELECT id, external_id, title, buyer FROM opportunities
    WHERE source = 'boamp' AND relevance IS NULL ORDER BY created_at LIMIT 40
  `;
  if (!todo.length) return { tenders: tenders.length, fresh, notified: 0 };

  // Un seul appel à l'IA pour tout le lot
  const { data } = await app.ai({
    system: tendersSystem,
    prompt: todo.map((f) => `[${f.external_id}] ${f.title} (acheteur : ${f.buyer ?? "inconnu"})`).join("\n"),
    schema: tendersSchema,
  });
  let notified = 0;
  for (const item of data.items) {
    const row = todo.find((f) => f.external_id === item.id);
    if (!row) continue;
    await app.sql`UPDATE opportunities SET relevance = ${item.relevance}, summary = ${item.summary} WHERE id = ${row.id}`;
    await logEvent(app.sql, "opportunity.new", `Appel d'offres : ${row.title}`, {
      opportunityId: row.id,
      data: { relevance: item.relevance },
    });
    if (item.relevance >= 60) {
      await app.notify.opportunity(row.id);
      await app.sql`UPDATE opportunities SET status = 'notified' WHERE id = ${row.id}`;
      notified++;
    }
  }
  return { tenders: tenders.length, fresh, notified };
}
