import { z } from "zod";

// Toute la configuration passe par l'environnement (fichier .env sur le VPS).
// Seules DATABASE_URL et les accès Telegram sont obligatoires : sans SMTP, l'agent
// prépare les brouillons mais n'envoie rien ; sans IMAP, il ne lit pas les réponses.

const csv = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));

const schema = z.object({
  DATABASE_URL: z.string().url(),
  TZ_NAME: z.string().default("Europe/Paris"),

  TELEGRAM_BOT_TOKEN: z.string().min(10),
  // Seul ce chat peut parler à l'agent (ton compte). /start t'affiche l'id si besoin.
  TELEGRAM_CHAT_ID: z.coerce.number().int(),
  // Dans un groupe : ton identifiant à toi, seul à pouvoir agir (par défaut, TELEGRAM_CHAT_ID,
  // qui est aussi ton identifiant en conversation privée).
  TELEGRAM_ADMIN_ID: z.coerce.number().int().optional(),
  // Droits donnés à d'autres membres : « 123456789:stats+run, 987654321:drafts »
  // (stats, run, drafts, opportunities, admin ; voir src/bot/access.ts). Sans droit : lecture seule.
  TELEGRAM_USERS: z.string().default(""),

  // Claude Code sur l'abonnement : jeton créé avec `claude setup-token`
  CLAUDE_BIN: z.string().default("claude"),
  // Trois niveaux pour ménager l'abonnement (Opus consomme la limite bien plus vite) :
  // léger pour classer, rédaction pour écrire, recherche pour l'étude complète d'un prospect.
  LIGHT_MODEL: z.string().default("haiku"),
  WRITING_MODEL: z.string().default("sonnet"),
  RESEARCH_MODEL: z.string().default("sonnet"),
  CLAUDE_TIMEOUT_MS: z.coerce.number().int().default(240_000),

  // Prospection
  COMMUNES: csv("73054,73285,73232,73176,73296,73304,73323,73197,73142,73006,73150,73181,73015,73227,73257,73071,73055,73206,73057"),
  NAF_CODES: csv("55.10Z,55.20Z,56.10A,56.10C,56.30Z,77.21Z,47.64Z,68.31Z,68.32A,79.90Z,93.29Z,43.22A,43.21A,96.02A"),
  ENRICH_PER_RUN: z.coerce.number().int().default(30),
  // Tri avant l'analyse (modèle léger) : écarte les sociétés sans intérêt, sans recherche web
  TRIAGE_PER_RUN: z.coerce.number().int().default(600),
  TRIAGE_MIN_SCORE: z.coerce.number().int().default(35),
  MIN_SCORE_FOR_DIGEST: z.coerce.number().int().default(60),

  // Envoi : ton adresse pro, en SMTP
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default("Jérémy, Alpentic <contact@alpentic.com>"),
  MAIL_DAILY_CAP: z.coerce.number().int().default(15),
  SIGNATURE: z
    .string()
    .default("Jérémy\nAlpentic, automatisations et sites web, basé en Savoie\nhttps://alpentic.com"),

  // Lecture de la boîte : réponses des prospects et alertes des plateformes freelance
  IMAP_HOST: z.string().optional(),
  IMAP_PORT: z.coerce.number().int().default(993),
  IMAP_USER: z.string().optional(),
  IMAP_PASS: z.string().optional(),
  IMAP_ALERTS_FOLDER: z.string().default("Alertes"),

  // Tableau de bord
  PORT: z.coerce.number().int().default(8080),
  DASHBOARD_PASSWORD: z.string().min(12),
  PUBLIC_URL: z.string().default("http://localhost:8080"),
  // Le site et l'espace client : les commerciaux y font leurs devis (/compte/devis)
  SITE_URL: z.string().default("http://localhost:3000"),

  // Planning (cron, heure de Paris)
  CRON_COLLECT: z.string().default("0 1 * * *"),
  CRON_ENRICH: z.string().default("30 2 * * *"),
  CRON_DIGEST: z.string().default("0 8 * * *"),
  CRON_INBOX: z.string().default("*/15 7-21 * * *"),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Configuration invalide :\n${lines.join("\n")}`);
  }
  return parsed.data;
}

export const smtpReady = (c: Config) => Boolean(c.SMTP_HOST && c.SMTP_USER && c.SMTP_PASS);
export const imapReady = (c: Config) => Boolean(c.IMAP_HOST && c.IMAP_USER && c.IMAP_PASS);
