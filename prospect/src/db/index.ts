import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate as drizzleMigrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { sql } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import * as schema from "./schema.ts";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

export function createDb(url: string, max = 5): { db: Db; close: () => Promise<void> } {
  const client = postgres(url, { max, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 5 }) };
}

const FOLDER = fileURLToPath(new URL("./migrations/", import.meta.url));
const TABLE = "drizzle_migrations";

// Applique les migrations Drizzle. Une base créée par les anciennes migrations SQL (table
// schema_migrations, jusqu'à 002_triage.sql) a déjà le schéma de 0000_init : on la marque
// comme appliquée au lieu de la rejouer. Verrou : deux démarrages simultanés ne migrent qu'une fois.
export async function migrate(db: Db): Promise<string[]> {
  const files = readMigrationFiles({ migrationsFolder: FOLDER });
  const baseline = files[0]!;
  const done: string[] = [];
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(727274)`);
    await tx.execute(sql.raw(`CREATE TABLE IF NOT EXISTS public.${TABLE} (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)`));
    const [{ n }] = (await tx.execute(sql.raw(`SELECT count(*)::int AS n FROM public.${TABLE}`))) as unknown as [{ n: number }];
    if (n > 0) return;
    const [{ legacy }] = (await tx.execute(
      sql`SELECT to_regclass('public.schema_migrations') IS NOT NULL AND to_regclass('public.leads') IS NOT NULL AS legacy`,
    )) as unknown as [{ legacy: boolean }];
    if (!legacy) return;
    const [{ ok }] = (await tx.execute(sql`SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE name = '002_triage.sql') AS ok`)) as unknown as [{ ok: boolean }];
    if (!ok) throw new Error("Base existante sans la migration 002_triage.sql : à mettre à jour avant de passer sur Drizzle");
    await tx.execute(sql`INSERT INTO ${sql.raw(`public.${TABLE}`)} (hash, created_at) VALUES (${baseline.hash}, ${baseline.folderMillis})`);
    done.push("0000_init (base existante reprise)");
  });
  const before = await countApplied(db);
  await drizzleMigrate(db, { migrationsFolder: FOLDER, migrationsSchema: "public", migrationsTable: TABLE });
  const after = await countApplied(db);
  for (const f of files.slice(before, after)) done.push(String(f.folderMillis));
  return done;
}

async function countApplied(db: Db): Promise<number> {
  const rows = (await db.execute(sql.raw(`SELECT count(*)::int AS n FROM public.${TABLE}`))) as unknown as { n: number }[];
  return rows[0]!.n;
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
  | "lead.assigned"
  | "lead.released"
  | "lead.stage"
  | "lead.note"
  | "seller"
  | "error";

export { schema };
