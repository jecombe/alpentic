import { defineConfig } from "drizzle-kit";

// Génère le SQL des migrations de l'espace client à partir du schéma Drizzle.
// `npm run db:generate` après chaque changement de shop/adapters/drizzle/schema.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./shop/adapters/drizzle/schema.ts",
  out: "./db/migrations",
  schemaFilter: ["shop"],
  migrations: { schema: "shop", table: "migrations" },
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost/alpentic" },
});
