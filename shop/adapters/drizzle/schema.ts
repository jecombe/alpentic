// Schéma Drizzle de l'espace client, dans le schéma PostgreSQL `shop`
// (les tables de la prospection restent dans `public`, même base).
// Migrations : `npm run db:generate` produit le SQL dans db/migrations, appliqué au démarrage.
import { sql } from "drizzle-orm";
import { bigserial, bigint, boolean, check, index, integer, jsonb, numeric, pgSchema, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const shop = pgSchema("shop");

const id = () => bigserial({ mode: "number" }).primaryKey();
const ref = (name: string) => bigint(name, { mode: "number" });
const ts = (name: string) => timestamp(name, { withTimezone: true });
const created = () => ts("created_at").notNull().defaultNow();

export const users = shop.table(
  "users",
  {
    id: id(),
    email: text().notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text().notNull(),
    kind: text({ enum: ["pro", "particulier"] }).notNull(),
    company: text(),
    siret: text(),
    vatNumber: text("vat_number"),
    phone: text(),
    address: text(),
    locale: text({ enum: ["fr", "en"] }).notNull().default("fr"),
    role: text({ enum: ["client", "admin"] }).notNull().default("client"),
    emailVerifiedAt: ts("email_verified_at"),
    stripeCustomerId: text("stripe_customer_id").unique(),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("users_email").on(sql`lower(${t.email})`),
    check("users_kind", sql`${t.kind} IN ('pro', 'particulier')`),
    check("users_role", sql`${t.role} IN ('client', 'admin')`),
  ],
);

// Seule l'empreinte du jeton est stockée : une fuite de la base n'ouvre aucun compte
export const sessions = shop.table(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: ref("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

export const emailTokens = shop.table("email_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: ref("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: text({ enum: ["verify", "reset"] }).notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: created(),
});

export const settings = shop.table("settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const offers = shop.table(
  "offers",
  {
    id: id(),
    slug: text().notNull().unique(),
    // web : commandé en ligne ; automation : commence par un rendez-vous
    category: text({ enum: ["web", "automation"] }).notNull().default("web"),
    nameFr: text("name_fr").notNull(),
    nameEn: text("name_en").notNull(),
    pitchFr: text("pitch_fr").notNull().default(""),
    pitchEn: text("pitch_en").notNull().default(""),
    includesFr: text("includes_fr").array().notNull().default(sql`'{}'`),
    includesEn: text("includes_en").array().notNull().default(sql`'{}'`),
    optionsFr: text("options_fr").array().notNull().default(sql`'{}'`),
    optionsEn: text("options_en").array().notNull().default(sql`'{}'`),
    optionsPriceCents: integer("options_price_cents").array().notNull().default(sql`'{}'`),
    priceCents: integer("price_cents").notNull(),
    launchPriceCents: integer("launch_price_cents"),
    launchPerkFr: text("launch_perk_fr").notNull().default(""),
    launchPerkEn: text("launch_perk_en").notNull().default(""),
    quoteOnly: boolean("quote_only").notNull().default(false),
    depositPct: integer("deposit_pct"),
    hostingYearlyCents: integer("hosting_yearly_cents").notNull().default(0),
    active: boolean().notNull().default(true),
    position: integer().notNull().default(0),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("offers_price", sql`${t.priceCents} > 0`),
    check("offers_deposit", sql`${t.depositPct} IS NULL OR ${t.depositPct} BETWEEN 1 AND 100`),
  ],
);

export const orderNumberSeq = shop.sequence("order_number");

export const ORDER_STATUSES = ["quote_requested", "pending_deposit", "in_progress", "delivered", "completed", "cancelled"] as const;

export const orders = shop.table(
  "orders",
  {
    id: id(),
    number: text().notNull().unique(),
    userId: ref("user_id").notNull().references(() => users.id),
    offerId: ref("offer_id").notNull().references(() => offers.id),
    offerNameFr: text("offer_name_fr").notNull(),
    offerNameEn: text("offer_name_en").notNull(),
    status: text({ enum: ORDER_STATUSES }).notNull(),
    projectName: text("project_name").notNull(),
    brief: text().notNull().default(""),
    domainMode: text("domain_mode", { enum: ["own", "buy", "later"] }).notNull(),
    domain: text(),
    // Options cochées à la commande, copiées en français et en anglais
    options: jsonb().$type<{ fr: string; en: string; priceCents?: number }[]>().notNull().default([]),
    launch: boolean().notNull().default(false),
    // Copie des conditions au moment de la commande
    priceCents: integer("price_cents"),
    depositPct: integer("deposit_pct").notNull(),
    vatRate: numeric("vat_rate", { precision: 5, scale: 2, mode: "number" }).notNull(),
    hostingYearlyCents: integer("hosting_yearly_cents").notNull().default(0),
    previewHost: text("preview_host").notNull().unique(),
    previewUrl: text("preview_url"),
    // Null : devis préparé par Jérémy, CGV acceptées au paiement de l'acompte
    termsAcceptedAt: ts("terms_accepted_at"),
    withdrawalWaiverAt: ts("withdrawal_waiver_at"),
    adminNote: text("admin_note").notNull().default(""),
    deliveredAt: ts("delivered_at"),
    completedAt: ts("completed_at"),
    cancelledAt: ts("cancelled_at"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("orders_user").on(t.userId, t.createdAt.desc()),
    index("orders_status").on(t.status),
    check("orders_status_check", sql`${t.status} IN ('quote_requested', 'pending_deposit', 'in_progress', 'delivered', 'completed', 'cancelled')`),
    check("orders_deposit", sql`${t.depositPct} BETWEEN 1 AND 100`),
  ],
);

export const payments = shop.table(
  "payments",
  {
    id: id(),
    orderId: ref("order_id").notNull().references(() => orders.id),
    kind: text({ enum: ["deposit", "balance", "milestone"] }).notNull(),
    // Étape de l'échéancier payée (kind = milestone)
    milestoneId: ref("milestone_id").references(() => orderMilestones.id),
    amountCents: integer("amount_cents").notNull(),
    status: text({ enum: ["pending", "processing", "paid", "failed", "expired", "refunded"] }).notNull().default("pending"),
    providerSessionId: text("provider_session_id").unique(),
    providerPaymentId: text("provider_payment_id"),
    providerInvoiceId: text("provider_invoice_id"),
    paidAt: ts("paid_at"),
    createdAt: created(),
  },
  (t) => [
    index("payments_order").on(t.orderId),
    // Une étape (acompte, solde ou étape de l'échéancier) n'est encaissée qu'une fois
    uniqueIndex("payments_paid_once").on(t.orderId, t.kind, sql`coalesce(${t.milestoneId}, 0)`).where(sql`${t.status} = 'paid'`),
    check("payments_amount", sql`${t.amountCents} > 0`),
  ],
);

// Rendez-vous d'un premier appel (automatisations). Un créneau ne peut être réservé qu'une fois.
export const bookings = shop.table(
  "bookings",
  {
    id: id(),
    userId: ref("user_id").notNull().references(() => users.id),
    offerId: ref("offer_id").references(() => offers.id),
    offerNameFr: text("offer_name_fr"),
    offerNameEn: text("offer_name_en"),
    format: text({ enum: ["phone", "video", "meeting"] }).notNull(),
    startsAt: ts("starts_at").notNull(),
    durationMin: integer("duration_min").notNull(),
    topic: text().notNull().default(""),
    status: text({ enum: ["booked", "cancelled", "done"] }).notNull().default("booked"),
    launch: boolean().notNull().default(false),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("bookings_slot_once").on(t.startsAt).where(sql`${t.status} = 'booked'`),
    index("bookings_user").on(t.userId, t.startsAt),
    index("bookings_starts").on(t.startsAt),
  ],
);

// Échanges sur une commande, entre le client et Jérémy
// Échéancier d'un projet livré par étapes : acompte + étapes = 100 % du prix
export const orderMilestones = shop.table(
  "order_milestones",
  {
    id: id(),
    orderId: ref("order_id").notNull().references(() => orders.id),
    position: integer().notNull(),
    label: text().notNull(),
    pct: integer().notNull(),
    status: text({ enum: ["pending", "ready", "paid"] }).notNull().default("pending"),
    readyAt: ts("ready_at"),
    paidAt: ts("paid_at"),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("order_milestones_position").on(t.orderId, t.position),
    check("order_milestones_status", sql`${t.status} IN ('pending', 'ready', 'paid')`),
    check("order_milestones_pct", sql`${t.pct} BETWEEN 1 AND 99`),
  ],
);

export const orderMessages = shop.table(
  "order_messages",
  {
    id: id(),
    orderId: ref("order_id").notNull().references(() => orders.id),
    author: text({ enum: ["client", "admin"] }).notNull(),
    body: text().notNull(),
    createdAt: created(),
  },
  (t) => [index("order_messages_order").on(t.orderId, t.createdAt)],
);

export const stripeEvents = shop.table("processed_events", {
  id: text().primaryKey(),
  receivedAt: ts("received_at").notNull().defaultNow(),
});

// File de tâches pour l'orchestrateur du VPS
export const jobs = shop.table(
  "jobs",
  {
    id: id(),
    kind: text().notNull(),
    orderId: ref("order_id").references(() => orders.id),
    payload: jsonb().notNull().default({}),
    status: text({ enum: ["pending", "running", "done", "failed"] }).notNull().default("pending"),
    attempts: integer().notNull().default(0),
    runAfter: ts("run_after").notNull().defaultNow(),
    lastError: text("last_error"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("jobs_pending").on(t.runAfter).where(sql`${t.status} = 'pending'`)],
);

export const audit = shop.table(
  "audit",
  {
    id: id(),
    actorId: ref("actor_id").references(() => users.id),
    orderId: ref("order_id").references(() => orders.id),
    action: text().notNull(),
    data: jsonb().notNull().default({}),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("audit_order").on(t.orderId, t.at)],
);
