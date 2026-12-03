import { defineConfig } from "drizzle-kit";

// `npm run db:generate` après un changement de src/db/schema.ts
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost/alpentic" },
});
