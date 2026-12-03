import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

export type Sql = postgres.Sql;

export function connect(url: string): Sql {
  return postgres(url, {
    max: 5,
    onnotice: () => {},
    // Les dates restent des objets Date, les entiers 64 bits des nombres
    types: { bigint: postgres.BigInt },
    transform: { undefined: null },
  });
}

const MIGRATIONS = new URL("./migrations/", import.meta.url);

// Applique, dans l'ordre, les fichiers SQL pas encore passés. Un verrou évite que
// deux démarrages simultanés (déploiement) appliquent la même migration.
export async function migrate(sql: Sql): Promise<string[]> {
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(727274)`;
    await tx`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`;
    const done = new Set((await tx<{ name: string }[]>`SELECT name FROM schema_migrations`).map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      await tx.unsafe(await readFile(new URL(f, MIGRATIONS), "utf8"));
      await tx`INSERT INTO schema_migrations (name) VALUES (${f})`;
      applied.push(f);
    }
  });
  return applied;
}

// Première ligne d'une requête qui en renvoie toujours une (agrégats)
export function one<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) throw new Error("Requête sans résultat");
  return row;
}

export type EventKind =
  | "collect"
  | "lead.new"
  | "lead.researched"
  | "lead.discarded"
  | "lead.status"
  | "draft.created"
  | "draft.approved"
  | "draft.rejected"
  | "draft.edited"
  | "mail.sent"
  | "mail.failed"
  | "mail.reply"
  | "optout"
  | "opportunity.new"
  | "digest"
  | "chat"
  | "error";

export async function logEvent(
  sql: Sql,
  kind: EventKind,
  message: string,
  ref: { leadId?: number; opportunityId?: number; data?: Record<string, unknown> } = {},
) {
  await sql`
    INSERT INTO events (kind, lead_id, opportunity_id, message, data)
    VALUES (${kind}, ${ref.leadId ?? null}, ${ref.opportunityId ?? null}, ${message}, ${sql.json((ref.data ?? {}) as postgres.JSONValue)})
  `;
}

// Enregistre chaque exécution de tâche (début, fin, statistiques ou erreur)
export async function track<T extends Record<string, unknown>>(sql: Sql, job: string, fn: () => Promise<T>): Promise<T> {
  const [run] = await sql<{ id: number }[]>`INSERT INTO runs (job) VALUES (${job}) RETURNING id`;
  try {
    const stats = await fn();
    await sql`UPDATE runs SET finished_at = now(), ok = true, stats = ${sql.json(stats as postgres.JSONValue)} WHERE id = ${run!.id}`;
    return stats;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sql`UPDATE runs SET finished_at = now(), ok = false, error = ${message} WHERE id = ${run!.id}`;
    await logEvent(sql, "error", `La tâche ${job} a échoué : ${message}`);
    throw err;
  }
}

export async function getSetting<T>(sql: Sql, key: string, fallback: T): Promise<T> {
  const [row] = await sql<{ value: T }[]>`SELECT value FROM settings WHERE key = ${key}`;
  return row ? row.value : fallback;
}

export async function setSetting(sql: Sql, key: string, value: unknown) {
  await sql`
    INSERT INTO settings (key, value) VALUES (${key}, ${sql.json(value as postgres.JSONValue)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
}
