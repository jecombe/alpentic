import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { createDb, migrate } from "../src/db/index.ts";
import { makeRepo } from "../src/db/repo.ts";
import { leads } from "../src/db/schema.ts";

// Passage aux migrations Drizzle : la base de production a été créée par les anciennes
// migrations SQL (001_init, 002_triage). Elle doit être reprise telle quelle, sans rien recréer.
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:test@localhost:54329/postgres";
const LEGACY = new URL("./fixtures/legacy/", import.meta.url);

async function legacyDatabase() {
  const name = `t_legacy_${randomBytes(4).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  const raw = postgres(url, { max: 1, onnotice: () => {} });
  await raw.unsafe(`CREATE TABLE schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`);
  for (const f of ["001_init.sql", "002_triage.sql"]) {
    await raw.unsafe(await readFile(new URL(f, LEGACY), "utf8"));
    await raw`INSERT INTO schema_migrations (name) VALUES (${f})`;
  }
  await raw`INSERT INTO leads (siret, name, status, score) VALUES ('12345678900012', 'Chalet existant', 'qualified', 77)`;
  // Prospects déjà étudiés : leur besoin est déduit à la migration
  await raw`INSERT INTO leads (siret, name, status, score, offer, website, audit, researched_at) VALUES
    ('22222222200011', 'Conciergerie sans site', 'qualified', 70, 'Automatisation : formulaire, devis (490 €+)', NULL, '{"found": true}', now()),
    ('33333333300011', 'Hôtel au site daté', 'qualified', 65, 'Site vitrine (990 €)', 'https://hotel.example', '{"found": true}', now()),
    ('44444444400011', 'Bar introuvable', 'qualified', 55, 'Assistant IA sur le site, FR/EN (790 €+)', NULL, '{"found": false}', now())`;
  await raw`INSERT INTO settings (key, value) VALUES ('paused', 'true'::jsonb)`;
  await raw.end();
  return {
    url,
    drop: async () => {
      await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

describe("migrations Drizzle", () => {
  it("reprend une base créée par les anciennes migrations, sans toucher aux données", async () => {
    const legacy = await legacyDatabase();
    const { db, close } = createDb(legacy.url);
    try {
      const applied = await migrate(db);
      assert.equal(applied[0], "0000_init (base existante reprise)");
      assert.equal(applied.length, 3, "puis les migrations suivantes (commerciaux, besoins)");
      assert.deepEqual(await migrate(db), [], "rien n'est rejoué au démarrage suivant");
      const repo = makeRepo(db);
      const [l] = await db.select().from(leads).where(eq(leads.siret, "12345678900012"));
      assert.equal(l!.name, "Chalet existant");
      assert.equal(l!.siren, "123456789");
      assert.equal(await repo.settings.get("paused", false), true);
      const needs = Object.fromEntries((await db.select({ name: leads.name, needs: leads.needs }).from(leads)).map((r) => [r.name, r.needs]));
      assert.deepEqual(needs["Conciergerie sans site"], ["site", "automation"], "pas de site trouvé + offre d'automatisation");
      assert.deepEqual(needs["Hôtel au site daté"], ["site"]);
      assert.deepEqual(needs["Bar introuvable"], ["automation"], "l'assistant « sur le site » n'est pas un besoin de site");
      assert.deepEqual(needs["Chalet existant"], [], "pas encore étudié");
      // La base reprise fonctionne avec les nouvelles requêtes
      const inserted = await repo.leads.insertMany([{ siret: "12345678900099", name: "Même société", source: "sirene" }]);
      assert.equal(inserted.length, 0, "une société déjà connue (même SIREN) n'est pas ajoutée deux fois");
    } finally {
      await close();
      await legacy.drop();
    }
  });

  it("refuse une ancienne base incomplète plutôt que de la marquer à jour", async () => {
    const name = `t_partial_${randomBytes(4).toString("hex")}`;
    const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
    await admin.unsafe(`CREATE DATABASE ${name}`);
    const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
    const raw = postgres(url, { max: 1, onnotice: () => {} });
    await raw.unsafe(`CREATE TABLE schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`);
    await raw.unsafe(await readFile(new URL("001_init.sql", LEGACY), "utf8"));
    await raw`INSERT INTO schema_migrations (name) VALUES ('001_init.sql')`;
    await raw.end();
    const { db, close } = createDb(url);
    try {
      await assert.rejects(migrate(db), /002_triage/);
    } finally {
      await close();
      await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    }
  });
});
