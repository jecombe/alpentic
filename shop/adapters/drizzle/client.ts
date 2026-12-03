import path from "node:path";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.ts";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

export function createDb(url: string, max = 10): { db: Db; close: () => Promise<void> } {
  const client = postgres(url, { max, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

export const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

// Applique les migrations générées par drizzle-kit (suivi dans shop.migrations)
export async function runMigrations(db: Db, folder = MIGRATIONS_DIR) {
  await migrate(db, { migrationsFolder: folder, migrationsSchema: "shop", migrationsTable: "migrations" });
}
