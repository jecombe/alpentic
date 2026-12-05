// Schéma Drizzle de la prospection (schéma PostgreSQL `public`).
// Les noms de champs reprennent ceux des colonnes : les vues et les prompts lisent `legal_name`, `opened_on`…
// Après un changement : `npm run db:generate`, puis le SQL produit dans src/db/migrations est appliqué au démarrage.
import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, check, date, foreignKey, index, integer, jsonb, pgTable, serial, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

// Étapes de vente d'un prospect pris par un commercial (voir src/sales/domain.ts)
export const SALES_STAGES = ["a_contacter", "injoignable", "a_rappeler", "en_discussion", "rdv", "devis", "gagne", "perdu"] as const;
export type SalesStage = (typeof SALES_STAGES)[number];

export const SELLER_RIGHTS = ["prendre", "envoyer", "devis", "etude", "opportunites"] as const;
export type SellerRight = (typeof SELLER_RIGHTS)[number];

// Commerciaux : un compte lié à un compte Telegram par un lien d'invitation à usage unique
export const sellers = pgTable(
  "sellers",
  {
    id: serial().primaryKey(),
    name: text().notNull(),
    telegram_id: bigint({ mode: "number" }).unique("sellers_telegram_id_key"),
    telegram_username: text(),
    active: boolean().notNull().default(true),
    // Adresse de son compte sur le site (devis) ; unique, en minuscules
    email: text().unique("sellers_email_key"),
    // Droits donnés par l'admin (voir SELLER_RIGHTS dans src/sales/domain.ts)
    rights: text().array().$type<SellerRight[]>().notNull().default(sql`ARRAY['prendre']::text[]`),
    // Empreinte SHA-256 du lien d'invitation : le lien lui-même n'est jamais stocké
    invite_hash: text().unique("sellers_invite_hash_key"),
    invite_expires_at: ts("invite_expires_at"),
    linked_at: ts("linked_at"),
    last_seen_at: ts("last_seen_at"),
    created_at: ts("created_at").notNull().defaultNow(),
  },
);

// Liens de connexion au tableau de bord, demandés par /connexion : 10 minutes, une seule fois
export const loginTokens = pgTable(
  "login_tokens",
  {
    hash: text().primaryKey(),
    seller_id: integer().notNull(),
    expires_at: ts("expires_at").notNull(),
    used_at: ts("used_at"),
    created_at: ts("created_at").notNull().defaultNow(),
  },
  (t) => [foreignKey({ name: "login_tokens_seller_id_fkey", columns: [t.seller_id], foreignColumns: [sellers.id] }).onDelete("cascade")],
);

export const LEAD_STATUSES = ["new", "qualified", "discarded", "draft_ready", "contacted", "replied", "won", "lost", "do_not_contact"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export type Audit = { observations?: string[]; found?: boolean; discard_reason?: string | null };

// Prospects : un établissement local (SIRET), ou une piste venue d'ailleurs
export const leads = pgTable(
  "leads",
  {
    id: serial().primaryKey(),
    siret: text().unique("leads_siret_key"),
    name: text().notNull(),
    legal_name: text(),
    naf: text(),
    commune_code: text(),
    commune: text(),
    address: text(),
    opened_on: date({ mode: "date" }),
    source: text().notNull().default("sirene"),
    status: text({ enum: LEAD_STATUSES }).notNull().default("new"),
    score: integer(),
    offer: text(),
    angle: text(),
    website: text(),
    email: text(),
    phone: text(),
    audit: jsonb().$type<Audit>().notNull().default({}),
    pagespeed: integer(),
    research_error: text(),
    researched_at: ts("researched_at"),
    created_at: ts("created_at").notNull().defaultNow(),
    updated_at: ts("updated_at").notNull().defaultNow(),
    // Une société = un seul prospect, même avec plusieurs établissements (on n'écrit qu'une fois)
    siren: text().generatedAlwaysAs(sql`left(siret, 9)`),
    // Tri rapide avant l'analyse complète : une note sur le seul nom et l'activité
    triage: integer(),
    triage_reason: text(),
    triaged_at: ts("triaged_at"),
    // Suivi commercial : qui s'en occupe, et où il en est
    assigned_to: integer(),
    assigned_at: ts("assigned_at"),
    stage: text({ enum: SALES_STAGES }),
    stage_at: ts("stage_at"),
    // Besoin repéré à l'étude : 'site', 'automation', ou les deux (src/needs.ts)
    needs: text().array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [
    check("leads_status_check", sql`${t.status} IN ('new','qualified','discarded','draft_ready','contacted','replied','won','lost','do_not_contact')`),
    uniqueIndex("leads_siren_key").on(t.siren).where(sql`${t.siren} IS NOT NULL`),
    index("leads_status_idx").on(t.status),
    index("leads_score_idx").on(t.score.desc().nullsLast()),
    foreignKey({ name: "leads_assigned_to_fkey", columns: [t.assigned_to], foreignColumns: [sellers.id] }).onDelete("set null"),
    check("leads_stage_check", sql`${t.stage} IS NULL OR ${t.stage} IN ('a_contacter','injoignable','a_rappeler','en_discussion','rdv','devis','gagne','perdu')`),
    index("leads_assigned_idx").on(t.assigned_to),
    index("leads_new_triage_idx").on(t.triage.desc().nullsLast()).where(sql`${t.status} = 'new'`),
  ],
);

export const DRAFT_STATUSES = ["pending", "approved", "sent", "rejected", "failed"] as const;

// Brouillons d'e-mails : rien ne part sans passer par 'approved'
export const drafts = pgTable(
  "drafts",
  {
    id: serial().primaryKey(),
    lead_id: integer().notNull(),
    kind: text({ enum: ["first", "followup"] }).notNull().default("first"),
    subject: text().notNull(),
    body: text().notNull(),
    status: text({ enum: DRAFT_STATUSES }).notNull().default("pending"),
    telegram_message_id: bigint({ mode: "number" }),
    smtp_message_id: text(),
    error: text(),
    created_at: ts("created_at").notNull().defaultNow(),
    decided_at: ts("decided_at"),
    sent_at: ts("sent_at"),
  },
  (t) => [
    foreignKey({ name: "drafts_lead_id_fkey", columns: [t.lead_id], foreignColumns: [leads.id] }).onDelete("cascade"),
    check("drafts_kind_check", sql`${t.kind} IN ('first','followup')`),
    check("drafts_status_check", sql`${t.status} IN ('pending','approved','sent','rejected','failed')`),
    index("drafts_lead_idx").on(t.lead_id),
    index("drafts_status_idx").on(t.status),
  ],
);

// Appels d'offres et demandes publiées (BOAMP, plateformes freelance)
export const opportunities = pgTable(
  "opportunities",
  {
    id: serial().primaryKey(),
    source: text().notNull(),
    external_id: text().notNull(),
    title: text().notNull(),
    buyer: text(),
    url: text(),
    deadline: ts("deadline"),
    summary: text(),
    relevance: integer(),
    status: text({ enum: ["new", "notified", "interested", "dismissed"] }).notNull().default("new"),
    raw: jsonb().notNull().default({}),
    created_at: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("opportunities_source_external_id_key").on(t.source, t.external_id),
    check("opportunities_status_check", sql`${t.status} IN ('new','notified','interested','dismissed')`),
  ],
);

// Journal : tout ce que l'agent fait, affiché dans le tableau de bord
export const events = pgTable(
  "events",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    at: ts("at").notNull().defaultNow(),
    kind: text().notNull(),
    lead_id: integer(),
    opportunity_id: integer(),
    // Le commercial à l'origine de l'action, s'il y en a un
    seller_id: integer(),
    message: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    foreignKey({ name: "events_lead_id_fkey", columns: [t.lead_id], foreignColumns: [leads.id] }).onDelete("set null"),
    foreignKey({ name: "events_opportunity_id_fkey", columns: [t.opportunity_id], foreignColumns: [opportunities.id] }).onDelete("set null"),
    foreignKey({ name: "events_seller_id_fkey", columns: [t.seller_id], foreignColumns: [sellers.id] }).onDelete("set null"),
    index("events_seller_idx").on(t.seller_id),
    index("events_at_idx").on(t.at.desc().nullsFirst()), index("events_lead_idx").on(t.lead_id),
  ],
);

// Exécutions des tâches planifiées
export const runs = pgTable(
  "runs",
  {
    id: serial().primaryKey(),
    job: text().notNull(),
    started_at: ts("started_at").notNull().defaultNow(),
    finished_at: ts("finished_at"),
    ok: boolean(),
    stats: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    error: text(),
  },
  (t) => [index("runs_started_idx").on(t.started_at.desc().nullsFirst())],
);

// Personnes qui ne veulent plus être contactées (RGPD)
export const optouts = pgTable("optouts", {
  email: text().primaryKey(),
  at: ts("at").notNull().defaultNow(),
  reason: text(),
});

export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
});

export type LeadRow = typeof leads.$inferSelect;
export type DraftRow = typeof drafts.$inferSelect;
export type SellerRow = typeof sellers.$inferSelect;
export type OpportunityRow = typeof opportunities.$inferSelect;
