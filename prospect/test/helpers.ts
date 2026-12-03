import { randomBytes } from "node:crypto";
import postgres from "postgres";
import type { Ai, App, Mailer, Notifier } from "../src/app.ts";
import { loadConfig, type Config } from "../src/config.ts";
import { connect, migrate, type Sql } from "../src/db/index.ts";

// Chaque fichier de test travaille dans sa propre base, créée puis supprimée.
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:test@localhost:54329/postgres";

export async function freshDb(): Promise<{ sql: Sql; url: string; drop: () => Promise<void> }> {
  const name = `t_${randomBytes(5).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  const sql = connect(url);
  await migrate(sql);
  return {
    sql,
    url,
    drop: async () => {
      await sql.end({ timeout: 2 });
      await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end({ timeout: 2 });
    },
  };
}

export function testConfig(over: Record<string, string> = {}): Config {
  return loadConfig({
    DATABASE_URL: "postgres://x:y@localhost:5432/z",
    TELEGRAM_BOT_TOKEN: "123456:TEST-TOKEN-abcdefghijklmnop",
    TELEGRAM_CHAT_ID: "4242",
    DASHBOARD_PASSWORD: "motdepasse-de-test-123",
    COMMUNES: "73296",
    NAF_CODES: "56.10A,55.10Z",
    ...over,
  });
}

export type Recorded = { texts: string[]; cards: number[]; opportunities: number[]; mails: { to: string; subject: string; text: string }[]; aiCalls: { system: string; prompt: string; tools?: string[]; model?: string }[] };

// Une IA de test : renvoie, dans l'ordre, les réponses qu'on lui donne
export function fakeAi(rec: Recorded, answers: unknown[]): Ai {
  return (async (req) => {
    rec.aiCalls.push({ system: req.system, prompt: req.prompt, tools: req.tools, model: req.model });
    if (!answers.length) throw new Error("IA de test : plus de réponse prévue");
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return { data: req.schema.parse(next), usage: { inputTokens: 1000, outputTokens: 200, webSearches: 2 } };
  }) as Ai;
}

export function makeApp(sql: Sql, opts: { answers?: unknown[]; config?: Record<string, string>; mailFails?: boolean } = {}) {
  const rec: Recorded = { texts: [], cards: [], opportunities: [], mails: [], aiCalls: [] };
  const mailer: Mailer = {
    ready: true,
    async send(msg) {
      if (opts.mailFails) throw new Error("SMTP indisponible");
      rec.mails.push(msg);
      return { messageId: `<test-${rec.mails.length}@alpentic>` };
    },
  };
  const notify: Notifier = {
    text: async (h) => void rec.texts.push(h),
    draftCard: async (id) => void rec.cards.push(id),
    opportunity: async (id) => void rec.opportunities.push(id),
  };
  const app: App = { sql, config: testConfig(opts.config), ai: fakeAi(rec, opts.answers ?? []), mailer, notify };
  return { app, rec };
}

export async function insertLead(sql: Sql, over: Record<string, unknown> = {}) {
  const row = {
    siret: randomBytes(7).toString("hex"),
    name: "Le Chalet Test",
    legal_name: "SAS CHALET TEST",
    naf: "56.10A",
    commune_code: "73296",
    commune: "Tignes",
    address: "Le Lac 73320 TIGNES",
    opened_on: "2025-11-02",
    source: "sirene",
    ...over,
  };
  const [lead] = await sql<{ id: number }[]>`INSERT INTO leads ${sql(row)} RETURNING id`;
  return lead!.id;
}

export const research = (over: Record<string, unknown> = {}) => ({
  found: true,
  website: "https://chalet-test.example",
  email: "contact@chalet-test.example",
  phone: "04 79 00 00 00",
  observations: ["Site uniquement en français", "Pas de réservation en ligne"],
  score: 82,
  offer: "Site vitrine (990 €)",
  angle: "Clientèle britannique sans page en anglais.",
  discard_reason: null,
  subject: "Votre carte en anglais",
  body: "Bonjour, j'ai vu que votre site n'existe qu'en français…",
  ...over,
});
