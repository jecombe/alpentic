// Accès aux données de la prospection : toutes les requêtes passent par ici, écrites avec Drizzle.
// Les tâches, le bot et le tableau de bord ne voient que ces fonctions, jamais de SQL.
import { and, asc, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, ne, notExists, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db, EventKind, Executor } from "./index.ts";
import { drafts, events, leads, loginTokens, opportunities, optouts, runs, sellers, settings, type Audit, type DraftRow, type LeadRow, type LeadStatus, type OpportunityRow, type SalesStage, type SellerRow } from "./schema.ts";
import type { Need, NeedFilter } from "../needs.ts";

const now = sql`now()`;
const daysAgo = (days: number) => sql`now() - make_interval(days => ${days})`;
const startOfDay = sql`date_trunc('day', now())`;

export type NewLead = Pick<typeof leads.$inferInsert, "siret" | "name" | "legal_name" | "naf" | "commune_code" | "commune" | "address" | "opened_on" | "source">;
export type EventRow = { id: number; at: Date; kind: string; lead_id: number | null; message: string; lead_name: string | null; seller_name?: string | null };
export type ResearchUpdate = {
  status: LeadStatus;
  score: number;
  offer: string;
  angle: string;
  website: string | null;
  email: string | null;
  phone: string | null;
  audit: Audit;
  pagespeed: number | null;
  needs: Need[];
};

function eventsRepo(db: Executor) {
  const withLeadName = { id: events.id, at: events.at, kind: events.kind, lead_id: events.lead_id, message: events.message, lead_name: leads.name };
  return {
    async log(kind: EventKind, message: string, ref: { leadId?: number; opportunityId?: number; sellerId?: number; data?: Record<string, unknown> } = {}) {
      await db.insert(events).values({ kind, message, lead_id: ref.leadId ?? null, opportunity_id: ref.opportunityId ?? null, seller_id: ref.sellerId ?? null, data: ref.data ?? {} });
    },
    // Ce qu'un commercial a fait, le plus récent en haut
    async forSeller(sellerId: number, limit: number): Promise<EventRow[]> {
      return db.select(withLeadName).from(events).leftJoin(leads, eq(leads.id, events.lead_id)).where(eq(events.seller_id, sellerId)).orderBy(desc(events.at)).limit(limit);
    },
    // Notes laissées sur un prospect, avec leur auteur
    async notes(leadId: number, limit: number) {
      return db
        .select({ at: events.at, message: events.message, seller_name: sellers.name })
        .from(events)
        .leftJoin(sellers, eq(sellers.id, events.seller_id))
        .where(and(eq(events.lead_id, leadId), eq(events.kind, "lead.note")))
        .orderBy(desc(events.at))
        .limit(limit);
    },
    async recent(limit: number): Promise<EventRow[]> {
      return db.select(withLeadName).from(events).leftJoin(leads, eq(leads.id, events.lead_id)).orderBy(desc(events.at)).limit(limit);
    },
    async page(opts: { kind?: string; limit: number; offset: number }): Promise<EventRow[]> {
      return db
        .select(withLeadName)
        .from(events)
        .leftJoin(leads, eq(leads.id, events.lead_id))
        .where(opts.kind ? eq(events.kind, opts.kind) : undefined)
        .orderBy(desc(events.at))
        .limit(opts.limit)
        .offset(opts.offset);
    },
    async forLead(leadId: number, limit: number): Promise<EventRow[]> {
      const rows = await db
        .select({ id: events.id, at: events.at, kind: events.kind, lead_id: events.lead_id, message: events.message, seller_name: sellers.name })
        .from(events)
        .leftJoin(sellers, eq(sellers.id, events.seller_id))
        .where(eq(events.lead_id, leadId))
        .orderBy(desc(events.at))
        .limit(limit);
      return rows.map((r) => ({ ...r, lead_name: null }));
    },
    async list(kind: string) {
      return db.select().from(events).where(eq(events.kind, kind)).orderBy(asc(events.id));
    },
    async repliesSince(days: number) {
      const [r] = await db.select({ n: count() }).from(events).where(and(eq(events.kind, "mail.reply"), gt(events.at, daysAgo(days))));
      return r!.n;
    },
  };
}

function runsRepo(db: Executor) {
  return {
    async start(job: string): Promise<number> {
      const [r] = await db.insert(runs).values({ job }).returning({ id: runs.id });
      return r!.id;
    },
    async succeed(id: number, stats: Record<string, unknown>) {
      await db.update(runs).set({ finished_at: now, ok: true, stats }).where(eq(runs.id, id));
    },
    async fail(id: number, error: string) {
      await db.update(runs).set({ finished_at: now, ok: false, error }).where(eq(runs.id, id));
    },
    async recent(limit: number) {
      return db
        .select({ job: runs.job, started_at: runs.started_at, finished_at: runs.finished_at, ok: runs.ok, stats: runs.stats, error: runs.error })
        .from(runs)
        .orderBy(desc(runs.started_at))
        .limit(limit);
    },
  };
}

function settingsRepo(db: Executor) {
  return {
    async get<T>(key: string, fallback: T): Promise<T> {
      const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key));
      return row ? (row.value as T) : fallback;
    },
    async set(key: string, value: unknown) {
      await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    },
  };
}

function optoutsRepo(db: Executor) {
  return {
    async has(email: string): Promise<boolean> {
      const rows = await db.select({ email: optouts.email }).from(optouts).where(eq(optouts.email, email.toLowerCase())).limit(1);
      return rows.length > 0;
    },
    async add(email: string, reason?: string) {
      await db.insert(optouts).values({ email: email.toLowerCase(), reason: reason ?? null }).onConflictDoNothing();
    },
    // Opposition demandée à la main : l'adresse du prospect, s'il en a une
    async addForLead(leadId: number, reason: string) {
      const [l] = await db.select({ email: leads.email }).from(leads).where(eq(leads.id, leadId));
      if (l?.email) await this.add(l.email, reason);
    },
  };
}

function leadsRepo(db: Executor) {
  const touch = { updated_at: now };
  return {
    // Une seule ligne par société : les doublons (SIRET ou SIREN déjà vus) sont ignorés
    async insertMany(rows: NewLead[]): Promise<{ id: number; name: string }[]> {
      if (!rows.length) return [];
      return db.insert(leads).values(rows).onConflictDoNothing().returning({ id: leads.id, name: leads.name });
    },
    async byId(id: number): Promise<LeadRow | null> {
      const [l] = await db.select().from(leads).where(eq(leads.id, id));
      return l ?? null;
    },
    async byIds(ids: number[]): Promise<LeadRow[]> {
      return ids.length ? db.select().from(leads).where(inArray(leads.id, ids)) : [];
    },
    async byEmail(email: string): Promise<LeadRow | null> {
      const [l] = await db.select().from(leads).where(sql`lower(${leads.email}) = lower(${email})`).limit(1);
      return l ?? null;
    },
    async toTriage(limit: number) {
      return db
        .select({ id: leads.id, name: leads.name, legal_name: leads.legal_name, naf: leads.naf, commune: leads.commune, opened_on: leads.opened_on })
        .from(leads)
        .where(and(eq(leads.status, "new"), isNull(leads.triaged_at)))
        .orderBy(sql`${leads.opened_on} DESC NULLS LAST`, asc(leads.id))
        .limit(limit);
    },
    async applyTriage(id: number, score: number, reason: string, drop: boolean) {
      await db
        .update(leads)
        .set({
          triage: score,
          triage_reason: reason,
          triaged_at: now,
          ...touch,
          status: drop ? "discarded" : "new",
          ...(drop ? { audit: sql`${leads.audit} || ${JSON.stringify({ discard_reason: `Écarté au tri : ${reason}` })}::jsonb` } : {}),
        })
        .where(and(eq(leads.id, id), eq(leads.status, "new")));
    },
    // Priorité aux mieux notés au tri, puis aux établissements récents (ils ont tout à construire)
    async toEnrich(limit: number): Promise<LeadRow[]> {
      return db
        .select()
        .from(leads)
        .where(and(eq(leads.status, "new"), isNull(leads.research_error)))
        .orderBy(sql`${leads.triaged_at} IS NULL`, sql`${leads.triage} DESC NULLS LAST`, sql`${leads.opened_on} DESC NULLS LAST`, asc(leads.created_at))
        .limit(limit);
    },
    // Résultat d'une étude, et le brouillon s'il y en a un : tout ou rien
    async applyResearch(id: number, u: ResearchUpdate, draft: { subject: string; body: string } | null) {
      await db.transaction(async (tx) => {
        await tx
          .update(leads)
          .set({ ...u, research_error: null, researched_at: now, ...touch })
          .where(eq(leads.id, id));
        if (draft) await tx.insert(drafts).values({ lead_id: id, kind: "first", ...draft });
      });
    },
    async setResearchError(id: number, message: string) {
      await db.update(leads).set({ research_error: message, ...touch }).where(eq(leads.id, id));
    },
    async setStatus(id: number, status: LeadStatus) {
      await db.update(leads).set({ status, ...touch }).where(eq(leads.id, id));
    },
    // Après un envoi : « contacté », sans faire reculer un prospect qui a déjà répondu ou signé
    async markContacted(id: number) {
      await db.update(leads).set({ status: "contacted", ...touch }).where(and(eq(leads.id, id), inArray(leads.status, ["new", "qualified", "draft_ready"])));
    },
    // Nouvelle étude demandée, sauf pour un prospect déjà en relation
    async resetForResearch(id: number) {
      await db
        .update(leads)
        .set({ status: "new", research_error: null })
        .where(and(eq(leads.id, id), notInArray(leads.status, ["contacted", "replied", "won", "do_not_contact"])));
    },
    // Contactés il y a `days` jours, sans réponse ni relance
    async dueForFollowup(days: number, limit: number) {
      const followup = alias(drafts, "f");
      return db
        .select({ lead: leads, first_subject: drafts.subject, first_body: drafts.body })
        .from(leads)
        .innerJoin(drafts, and(eq(drafts.lead_id, leads.id), eq(drafts.kind, "first"), eq(drafts.status, "sent")))
        .where(
          and(
            eq(leads.status, "contacted"),
            lt(drafts.sent_at, daysAgo(days)),
            notExists(db.select({ x: sql`1` }).from(followup).where(and(eq(followup.lead_id, leads.id), eq(followup.kind, "followup")))),
          ),
        )
        .limit(limit);
    },
    // Bons prospects sans e-mail, étudiés depuis la veille : à appeler ou à aller voir
    async toCall(minScore: number, limit: number): Promise<LeadRow[]> {
      return db
        .select()
        .from(leads)
        .where(and(eq(leads.status, "qualified"), isNull(leads.email), sql`${leads.score} >= ${minScore}`, gt(leads.researched_at, daysAgo(1))))
        .orderBy(desc(leads.score))
        .limit(limit);
    },
    async top(limit: number): Promise<LeadRow[]> {
      return db
        .select()
        .from(leads)
        .where(inArray(leads.status, ["draft_ready", "qualified"]))
        .orderBy(sql`${leads.score} DESC NULLS LAST`)
        .limit(limit);
    },
    async search(f: { status?: LeadStatus; commune?: string; q?: string; seller?: number | "libre"; need?: NeedFilter; limit: number; offset: number }): Promise<LeadRow[]> {
      const conds: SQL[] = [];
      if (f.need === "both") conds.push(sql`${leads.needs} @> ARRAY['site','automation']::text[]`);
      else if (f.need) conds.push(sql`${f.need} = ANY(${leads.needs})`);
      if (f.seller === "libre") conds.push(isNull(leads.assigned_to));
      else if (f.seller !== undefined) conds.push(eq(leads.assigned_to, f.seller));
      if (f.status) conds.push(eq(leads.status, f.status));
      if (f.commune) conds.push(eq(leads.commune, f.commune));
      if (f.q) conds.push(or(ilike(leads.name, `%${f.q}%`), ilike(leads.legal_name, `%${f.q}%`))!);
      return db
        .select()
        .from(leads)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(sql`${leads.status} = 'new'`, sql`${leads.score} DESC NULLS LAST`, desc(leads.updated_at))
        .limit(f.limit)
        .offset(f.offset);
    },
    async communes() {
      return db
        .select({ commune: sql<string>`${leads.commune}`, n: count() })
        .from(leads)
        .where(isNotNull(leads.commune))
        .groupBy(leads.commune)
        .orderBy(asc(leads.commune));
    },
    async countByStatus(): Promise<{ status: string; n: number }[]> {
      return db.select({ status: leads.status, n: count() }).from(leads).groupBy(leads.status);
    },
    // Ce que le bot sait des prospects récemment traités, pour la discussion
    async recentlyWorked(limit: number) {
      return db
        .select({ id: leads.id, name: leads.name, commune: leads.commune, naf: leads.naf, score: leads.score, status: leads.status, email: leads.email })
        .from(leads)
        .where(ne(leads.status, "new"))
        .orderBy(desc(leads.updated_at))
        .limit(limit);
    },
  };
}

function sellersRepo(db: Executor) {
  return {
    async create(name: string, inviteHash: string, inviteExpires: Date): Promise<SellerRow> {
      const [row] = await db.insert(sellers).values({ name, invite_hash: inviteHash, invite_expires_at: inviteExpires }).returning();
      return row!;
    },
    async byId(id: number): Promise<SellerRow | null> {
      const [row] = await db.select().from(sellers).where(eq(sellers.id, id));
      return row ?? null;
    },
    async byTelegram(telegramId: number): Promise<SellerRow | null> {
      const [row] = await db.select().from(sellers).where(eq(sellers.telegram_id, telegramId));
      return row ?? null;
    },
    async byEmail(email: string): Promise<SellerRow | null> {
      const [row] = await db.select().from(sellers).where(eq(sellers.email, email.toLowerCase()));
      return row ?? null;
    },
    async all(): Promise<SellerRow[]> {
      return db.select().from(sellers).orderBy(desc(sellers.active), asc(sellers.name));
    },
    // Nouveau lien d'invitation : l'ancien compte Telegram est délié (téléphone perdu, mauvais compte…)
    async resetInvite(id: number, inviteHash: string, inviteExpires: Date) {
      await db
        .update(sellers)
        .set({ invite_hash: inviteHash, invite_expires_at: inviteExpires, telegram_id: null, telegram_username: null, linked_at: null })
        .where(eq(sellers.id, id));
    },
    // Le lien ne sert qu'une fois, avant expiration, pour un compte actif pas encore lié
    async linkByInvite(inviteHash: string, telegramId: number, username: string | null): Promise<SellerRow | null> {
      const [row] = await db
        .update(sellers)
        .set({ telegram_id: telegramId, telegram_username: username, invite_hash: null, invite_expires_at: null, linked_at: now, last_seen_at: now })
        .where(and(eq(sellers.invite_hash, inviteHash), gt(sellers.invite_expires_at, now), isNull(sellers.telegram_id), eq(sellers.active, true)))
        .returning();
      return row ?? null;
    },
    async update(id: number, patch: Partial<Pick<SellerRow, "active" | "rights" | "name" | "email">>) {
      await db.update(sellers).set(patch).where(eq(sellers.id, id));
    },
    async seen(id: number) {
      await db.update(sellers).set({ last_seen_at: now }).where(eq(sellers.id, id));
    },
    async createLogin(sellerId: number, hash: string, expires: Date) {
      // Un seul lien valable à la fois : les précédents sont annulés
      await db.delete(loginTokens).where(eq(loginTokens.seller_id, sellerId));
      await db.insert(loginTokens).values({ hash, seller_id: sellerId, expires_at: expires });
    },
    // Consomme le lien (une fois, avant expiration) et renvoie le commercial s'il est toujours actif
    async consumeLogin(hash: string): Promise<SellerRow | null> {
      const [t] = await db
        .update(loginTokens)
        .set({ used_at: now })
        .where(and(eq(loginTokens.hash, hash), isNull(loginTokens.used_at), gt(loginTokens.expires_at, now)))
        .returning({ seller_id: loginTokens.seller_id });
      if (!t) return null;
      const [s] = await db.select().from(sellers).where(and(eq(sellers.id, t.seller_id), eq(sellers.active, true)));
      return s ?? null;
    },
  };
}

export type StageCount = { stage: SalesStage | null; n: number };

// Attribution des prospects aux commerciaux et étapes de vente
function salesRepo(db: Executor) {
  const takeable: LeadStatus[] = ["qualified", "draft_ready", "contacted", "replied"];
  const open = sql`(${leads.stage} IS NULL OR ${leads.stage} NOT IN ('gagne', 'perdu'))`;
  const stageOrder = sql`array_position(ARRAY['a_rappeler','rdv','devis','en_discussion','a_contacter','injoignable','gagne','perdu']::text[], ${leads.stage})`;
  return {
    // Prise atomique : deux commerciaux qui appuient en même temps, un seul l'obtient
    async take(leadId: number, sellerId: number): Promise<LeadRow | null> {
      const [row] = await db
        .update(leads)
        .set({ assigned_to: sellerId, assigned_at: now, stage: "a_contacter", stage_at: now, updated_at: now })
        .where(and(eq(leads.id, leadId), isNull(leads.assigned_to), inArray(leads.status, takeable)))
        .returning();
      return row ?? null;
    },
    // Attribution par l'admin (ou retrait si sellerId est null)
    async assign(leadId: number, sellerId: number | null) {
      await db
        .update(leads)
        .set(
          sellerId === null
            ? { assigned_to: null, assigned_at: null, stage: null, stage_at: null, updated_at: now }
            : { assigned_to: sellerId, assigned_at: now, stage: sql`coalesce(${leads.stage}, 'a_contacter')`, stage_at: sql`coalesce(${leads.stage_at}, now())`, updated_at: now },
        )
        .where(eq(leads.id, leadId));
    },
    async setStage(leadId: number, stage: SalesStage, status: LeadStatus) {
      await db.update(leads).set({ stage, stage_at: now, status, updated_at: now }).where(eq(leads.id, leadId));
    },
    // Libère tous les prospects en cours d'un commercial (départ, désactivation)
    async releaseAll(sellerId: number): Promise<number> {
      const rows = await db
        .update(leads)
        .set({ assigned_to: null, assigned_at: null, stage: null, stage_at: null, updated_at: now })
        .where(and(eq(leads.assigned_to, sellerId), open))
        .returning({ id: leads.id });
      return rows.length;
    },
    // Le portefeuille : d'abord ce qui demande une action (à rappeler, RDV, devis), les clos à la fin
    async portfolio(sellerId: number, opts: { stage?: SalesStage; withClosed?: boolean } = {}): Promise<LeadRow[]> {
      return db
        .select()
        .from(leads)
        .where(and(eq(leads.assigned_to, sellerId), opts.stage ? eq(leads.stage, opts.stage) : opts.withClosed ? undefined : open))
        .orderBy(stageOrder, desc(leads.stage_at));
    },
    // Prospects libres, prêts à être pris : les mieux notés d'abord
    async available(limit: number): Promise<LeadRow[]> {
      return db
        .select()
        .from(leads)
        .where(and(isNull(leads.assigned_to), inArray(leads.status, takeable)))
        .orderBy(sql`${leads.score} DESC NULLS LAST`, desc(leads.updated_at))
        .limit(limit);
    },
    async countsByStage(sellerId: number): Promise<StageCount[]> {
      return db.select({ stage: leads.stage, n: count() }).from(leads).where(eq(leads.assigned_to, sellerId)).groupBy(leads.stage);
    },
    // Pour la page Équipe : les étapes de chaque commercial
    async countsBySeller(): Promise<{ seller_id: number; stage: SalesStage | null; n: number }[]> {
      const rows = await db
        .select({ seller_id: leads.assigned_to, stage: leads.stage, n: count() })
        .from(leads)
        .where(isNotNull(leads.assigned_to))
        .groupBy(leads.assigned_to, leads.stage);
      return rows as { seller_id: number; stage: SalesStage | null; n: number }[];
    },
    async pendingDrafts(sellerId: number, limit: number) {
      return db
        .select({ id: drafts.id })
        .from(drafts)
        .innerJoin(leads, eq(leads.id, drafts.lead_id))
        .where(and(eq(drafts.status, "pending"), eq(leads.assigned_to, sellerId)))
        .orderBy(sql`${drafts.kind} = 'followup' DESC`, sql`${leads.score} DESC NULLS LAST`)
        .limit(limit);
    },
  };
}

export type ClaimResult = { draft: DraftRow; lead: LeadRow } | { error: string };

function draftsRepo(db: Executor) {
  return {
    async create(leadId: number, kind: "first" | "followup", subject: string, body: string): Promise<number> {
      const [d] = await db.insert(drafts).values({ lead_id: leadId, kind, subject, body }).returning({ id: drafts.id });
      return d!.id;
    },
    async byId(id: number): Promise<DraftRow | null> {
      const [d] = await db.select().from(drafts).where(eq(drafts.id, id));
      return d ?? null;
    },
    async withLead(id: number): Promise<{ draft: DraftRow; lead: LeadRow } | null> {
      const [row] = await db.select({ draft: drafts, lead: leads }).from(drafts).innerJoin(leads, eq(leads.id, drafts.lead_id)).where(eq(drafts.id, id));
      return row ?? null;
    },
    async forLead(leadId: number): Promise<DraftRow[]> {
      return db.select().from(drafts).where(eq(drafts.lead_id, leadId)).orderBy(desc(drafts.created_at), desc(drafts.id));
    },
    async latestPendingForLead(leadId: number): Promise<number | null> {
      const [d] = await db
        .select({ id: drafts.id })
        .from(drafts)
        .where(and(eq(drafts.lead_id, leadId), eq(drafts.status, "pending")))
        .orderBy(desc(drafts.id))
        .limit(1);
      return d?.id ?? null;
    },
    // Brouillons pas encore montrés sur Telegram : les relances, puis les meilleurs scores
    // Tous les brouillons en attente, déjà montrés ou non (commande /brouillons)
    async allPending(limit: number) {
      return db
        .select({ id: drafts.id })
        .from(drafts)
        .innerJoin(leads, eq(leads.id, drafts.lead_id))
        .where(eq(drafts.status, "pending"))
        .orderBy(sql`${drafts.kind} = 'followup' DESC`, sql`${leads.score} DESC NULLS LAST`)
        .limit(limit);
    },
    async notShownYet(limit: number) {
      return db
        .select({ id: drafts.id })
        .from(drafts)
        .innerJoin(leads, eq(leads.id, drafts.lead_id))
        .where(and(eq(drafts.status, "pending"), isNull(drafts.telegram_message_id)))
        .orderBy(sql`${drafts.kind} = 'followup' DESC`, sql`${leads.score} DESC NULLS LAST`)
        .limit(limit);
    },
    async setTelegramMessage(id: number, messageId: number) {
      await db.update(drafts).set({ telegram_message_id: messageId }).where(eq(drafts.id, id));
    },
    async rewrite(id: number, subject: string, body: string) {
      await db.update(drafts).set({ subject, body }).where(eq(drafts.id, id));
    },
    async reject(id: number) {
      await db.update(drafts).set({ status: "rejected", decided_at: now }).where(eq(drafts.id, id));
    },
    // Écarte les brouillons en attente d'un prospect (tous, ou seulement les relances)
    async rejectPendingForLead(leadId: number, onlyFollowups = false) {
      await db
        .update(drafts)
        .set({ status: "rejected", decided_at: now })
        .where(and(eq(drafts.lead_id, leadId), eq(drafts.status, "pending"), onlyFollowups ? eq(drafts.kind, "followup") : undefined));
    },
    // Réserve un brouillon pour l'envoi. Verrou sur la ligne : deux appuis rapides ne partent qu'une fois.
    async claimForSending(id: number, dailyCap: number): Promise<ClaimResult> {
      return db.transaction(async (tx) => {
        const [draft] = await tx.select().from(drafts).where(eq(drafts.id, id)).for("update");
        if (!draft) return { error: "Brouillon introuvable" };
        if (draft.status !== "pending") return { error: `Ce brouillon est déjà ${draft.status === "sent" ? "envoyé" : "traité"}` };
        const [lead] = await tx.select().from(leads).where(eq(leads.id, draft.lead_id));
        if (!lead?.email) return { error: "Pas d'adresse e-mail pour ce prospect" };
        const optedOut = await tx.select({ e: optouts.email }).from(optouts).where(eq(optouts.email, lead.email.toLowerCase())).limit(1);
        if (lead.status === "do_not_contact" || optedOut.length) return { error: "Ce contact a demandé à ne plus recevoir de messages" };
        const [{ n }] = (await tx
          .select({ n: count() })
          .from(drafts)
          .where(and(eq(drafts.status, "sent"), gt(drafts.sent_at, startOfDay)))) as [{ n: number }];
        if (n >= dailyCap) return { error: `Limite de ${dailyCap} envois par jour atteinte, réessaie demain` };
        await tx.update(drafts).set({ status: "approved", decided_at: now }).where(eq(drafts.id, id));
        return { draft, lead };
      });
    },
    async markSent(id: number, messageId: string) {
      await db.update(drafts).set({ status: "sent", sent_at: now, smtp_message_id: messageId }).where(eq(drafts.id, id));
    },
    // Échec d'envoi : le brouillon redevient en attente pour pouvoir réessayer
    async markSendFailed(id: number, error: string) {
      await db.update(drafts).set({ status: "pending", error }).where(eq(drafts.id, id));
    },
    async counts() {
      const [r] = await db
        .select({
          sent: sql<number>`count(*) FILTER (WHERE ${drafts.status} = 'sent')::int`,
          today: sql<number>`count(*) FILTER (WHERE ${drafts.status} = 'sent' AND ${drafts.sent_at} > ${startOfDay})::int`,
          pending: sql<number>`count(*) FILTER (WHERE ${drafts.status} = 'pending')::int`,
        })
        .from(drafts);
      return r!;
    },
  };
}

function opportunitiesRepo(db: Executor) {
  return {
    // Renvoie l'identifiant, ou null si l'opportunité était déjà connue
    async insert(o: Pick<typeof opportunities.$inferInsert, "source" | "external_id" | "title" | "buyer" | "url" | "deadline" | "relevance" | "summary" | "raw">): Promise<number | null> {
      const [row] = await db.insert(opportunities).values(o).onConflictDoNothing({ target: [opportunities.source, opportunities.external_id] }).returning({ id: opportunities.id });
      return row?.id ?? null;
    },
    // Avis pas encore notés, y compris ceux d'une nuit où l'IA n'a pas répondu
    async unscored(source: string, limit: number) {
      return db
        .select({ id: opportunities.id, external_id: opportunities.external_id, title: opportunities.title, buyer: opportunities.buyer })
        .from(opportunities)
        .where(and(eq(opportunities.source, source), isNull(opportunities.relevance)))
        .orderBy(asc(opportunities.created_at))
        .limit(limit);
    },
    async score(id: number, relevance: number, summary: string) {
      await db.update(opportunities).set({ relevance, summary }).where(eq(opportunities.id, id));
    },
    async setStatus(id: number, status: OpportunityRow["status"]) {
      await db.update(opportunities).set({ status }).where(eq(opportunities.id, id));
    },
    async byId(id: number): Promise<OpportunityRow | null> {
      const [o] = await db.select().from(opportunities).where(eq(opportunities.id, id));
      return o ?? null;
    },
    // Par défaut sans les avis écartés (hors sujet), les plus pertinents d'abord
    async latest(limit: number, opts: { withDismissed?: boolean } = {}): Promise<OpportunityRow[]> {
      return db
        .select()
        .from(opportunities)
        .where(opts.withDismissed ? undefined : ne(opportunities.status, "dismissed"))
        .orderBy(desc(opportunities.created_at))
        .limit(limit);
    },
    async countDismissed(): Promise<number> {
      const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(opportunities).where(eq(opportunities.status, "dismissed"));
      return r?.n ?? 0;
    },
  };
}

// Chiffres agrégés : résumé du matin et vue d'ensemble du tableau de bord
function statsRepo(db: Executor) {
  const n = (q: SQL) => sql<number>`(${q})::int`;
  return {
    async lastDay() {
      const [r] = await db.execute<{ found: number; studied: number; sent: number; replies: number }>(sql`
        SELECT
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.created_at} > ${daysAgo(1)}`)} AS found,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.researched_at} > ${daysAgo(1)}`)} AS studied,
          ${n(sql`SELECT count(*) FROM ${drafts} WHERE ${drafts.sent_at} > ${daysAgo(1)}`)} AS sent,
          ${n(sql`SELECT count(*) FROM ${events} WHERE ${events.kind} = 'mail.reply' AND ${events.at} > ${daysAgo(1)}`)} AS replies
      `);
      return r!;
    },
    // Besoins des prospects retenus depuis la veille (résumé du matin)
    async needsLastDay() {
      const kept = sql`${leads.researched_at} > ${daysAgo(1)} AND ${leads.status} IN ('qualified', 'draft_ready')`;
      const [r] = await db.execute<{ site: number; automation: number; both: number; hot: number }>(sql`
        SELECT
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${kept} AND ${leads.needs} = ARRAY['site']::text[]`)} AS site,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${kept} AND ${leads.needs} = ARRAY['automation']::text[]`)} AS automation,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${kept} AND ${leads.needs} @> ARRAY['site','automation']::text[]`)} AS both,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${kept} AND ${leads.score} >= 75`)} AS hot
      `);
      return r!;
    },
    async funnel() {
      const interesting = sql.join(["qualified", "draft_ready", "contacted", "replied", "won"].map((s) => sql`${s}`), sql`, `);
      const [r] = await db.execute<Record<string, number>>(sql`
        SELECT
          ${n(sql`SELECT count(*) FROM ${leads}`)} AS total,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.researched_at} IS NOT NULL`)} AS studied,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.status} IN (${interesting})`)} AS interesting,
          ${n(sql`SELECT count(*) FROM ${drafts} WHERE ${drafts.status} = 'pending'`)} AS pending,
          ${n(sql`SELECT count(DISTINCT ${drafts.lead_id}) FROM ${drafts} WHERE ${drafts.status} = 'sent'`)} AS contacted,
          ${n(sql`SELECT count(*) FROM ${drafts} WHERE ${drafts.status} = 'sent'`)} AS sent,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.status} IN ('replied', 'won')`)} AS replied,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.status} = 'won'`)} AS won,
          ${n(sql`SELECT count(*) FROM ${leads} WHERE ${leads.researched_at} > ${daysAgo(7)}`)} AS studied7,
          ${n(sql`SELECT count(*) FROM ${drafts} WHERE ${drafts.sent_at} > ${daysAgo(7)}`)} AS sent7
      `);
      return r!;
    },
  };
}

export function makeRepo(db: Db) {
  return {
    leads: leadsRepo(db),
    drafts: draftsRepo(db),
    opportunities: opportunitiesRepo(db),
    events: eventsRepo(db),
    runs: runsRepo(db),
    settings: settingsRepo(db),
    optouts: optoutsRepo(db),
    sellers: sellersRepo(db),
    sales: salesRepo(db),
    stats: statsRepo(db),
    async ping() {
      await db.execute(sql`SELECT 1`);
    },
  };
}

export type Repo = ReturnType<typeof makeRepo>;
