import type { App } from "../app.ts";
import { fetchCommune, type Establishment } from "../sources/sirene.ts";
import { fetchTenders } from "../sources/boamp.ts";
import { tendersSchema, tendersSystem } from "../ai/prompts.ts";

// Collecte nocturne : nouveaux établissements dans l'annuaire, nouveaux appels d'offres.

// Date d'une source externe ; une valeur illisible devient null plutôt que de faire échouer l'insertion
const toDate = (s: string | null) => {
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export async function insertEstablishments(app: App, list: Establishment[]) {
  // Une seule ligne par société (SIREN = 9 premiers chiffres du SIRET)
  const unique = [...new Map(list.map((e) => [e.siret.slice(0, 9), e])).values()];
  return app.repo.leads.insertMany(
    unique.map((e) => ({
    siret: e.siret,
    name: e.name,
    legal_name: e.legalName,
    naf: e.naf,
    commune_code: e.communeCode,
    commune: e.commune,
    address: e.address,
    opened_on: toDate(e.openedOn),
    source: "sirene",
    })),
  );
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
        await app.repo.events.log("lead.new", `${inserted.length} nouveaux prospects à ${commune}`, {
          data: { commune, ids: inserted.map((r) => r.id), names: inserted.slice(0, 12).map((r) => r.name) },
        });
      }
    } catch (err) {
      failures.push(`${code} : ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failures.length === app.config.COMMUNES.length) throw new Error(`Annuaire injoignable. ${failures[0]}`);
  await app.repo.events.log("collect", `Annuaire parcouru : ${found} établissements, ${added} nouveaux`, { data: { found, added, failures } });
  return { found, added, failures: failures.length };
}

// Au-dessus : signalé sur Telegram. En dessous : hors sujet, écarté et masqué du tableau de bord.
export const NOTIFY_FROM = 60;
export const DISMISS_BELOW = 30;

export async function collectTenders(app: App, fetchImpl?: typeof fetch) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const tenders = await fetchTenders({ since, fetchImpl });
  let fresh = 0;
  for (const t of tenders) {
    const id = await app.repo.opportunities.insert({ source: "boamp", external_id: t.externalId, title: t.title, buyer: t.buyer, url: t.url, deadline: toDate(t.deadline), raw: t });
    if (id !== null) fresh++;
  }

  // Tous les avis pas encore notés, y compris ceux d'une nuit où l'IA n'a pas répondu
  const todo = await app.repo.opportunities.unscored("boamp", 40);
  if (!todo.length) return { tenders: tenders.length, fresh, notified: 0 };

  // Un seul appel à l'IA pour tout le lot
  const { data } = await app.ai({
    system: tendersSystem,
    model: app.config.LIGHT_MODEL,
    prompt: todo.map((f) => `[${f.external_id}] ${f.title} (acheteur : ${f.buyer ?? "inconnu"})`).join("\n"),
    schema: tendersSchema,
  });
  let notified = 0;
  for (const item of data.items) {
    const row = todo.find((f) => f.external_id === item.id);
    if (!row) continue;
    await app.repo.opportunities.score(row.id, item.relevance, item.summary);
    await app.repo.events.log("opportunity.new", `Appel d'offres : ${row.title}`, {
      opportunityId: row.id,
      data: { relevance: item.relevance },
    });
    if (item.relevance >= NOTIFY_FROM) {
      await app.notify.opportunity(row.id);
      await app.repo.opportunities.setStatus(row.id, "notified");
      notified++;
    } else if (item.relevance < DISMISS_BELOW) {
      await app.repo.opportunities.setStatus(row.id, "dismissed");
    }
  }
  return { tenders: tenders.length, fresh, notified };
}
