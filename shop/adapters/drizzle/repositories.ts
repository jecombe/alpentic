// Adaptateurs Drizzle : implémentent les ports de shop/ports sur PostgreSQL.
// Les identifiants sont des nombres en base et des chaînes dans le domaine.
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Booking } from "../../domain/booking.ts";
import type { Milestone } from "../../domain/milestone.ts";
import type { Offer, OfferInput } from "../../domain/offer.ts";
import type { Order } from "../../domain/order.ts";
import type { Payment } from "../../domain/payment.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../domain/settings.ts";
import type { User } from "../../domain/user.ts";
import type { OrderPatch, OrderWithCustomer, Repos, Transactor } from "../../ports/index.ts";
import type { Db, Executor } from "./client.ts";
import * as t from "./schema.ts";

// Un identifiant venu d'une URL peut être n'importe quoi : on ne l'envoie à la base que s'il est numérique
const num = (id: string): number | null => (/^\d{1,15}$/.test(id) ? Number(id) : null);

type UserRow = typeof t.users.$inferSelect;
const toUser = ({ passwordHash: _, ...r }: UserRow): User => ({ ...r, id: String(r.id) });

type OfferRow = typeof t.offers.$inferSelect;
const toOffer = ({ createdAt: _c, updatedAt: _u, ...r }: OfferRow): Offer => ({ ...r, id: String(r.id) });

type OrderRow = typeof t.orders.$inferSelect;
const toOrder = (r: OrderRow): Order => ({ ...r, id: String(r.id), userId: String(r.userId), offerId: String(r.offerId), vatRate: Number(r.vatRate) });

type PaymentRow = typeof t.payments.$inferSelect;
const toPayment = (r: PaymentRow): Payment => ({ ...r, id: String(r.id), orderId: String(r.orderId), milestoneId: r.milestoneId === null ? null : String(r.milestoneId) });

type MilestoneRow = typeof t.orderMilestones.$inferSelect;
const toMilestone = ({ createdAt: _, ...r }: MilestoneRow): Milestone => ({ ...r, id: String(r.id), orderId: String(r.orderId) });

const customerCols = { id: t.users.id, email: t.users.email, name: t.users.name, kind: t.users.kind, company: t.users.company, phone: t.users.phone, locale: t.users.locale };
const toWithCustomer = (r: { o: OrderRow; c: { id: number; email: string; name: string; kind: "pro" | "particulier"; company: string | null; phone: string | null; locale: "fr" | "en" } }): OrderWithCustomer => ({
  ...toOrder(r.o),
  customer: { ...r.c, id: String(r.c.id) },
});

type BookingRow = typeof t.bookings.$inferSelect;
const toBooking = (r: BookingRow): Booking => ({ ...r, id: String(r.id), userId: String(r.userId), offerId: r.offerId === null ? null : String(r.offerId) });
const bookingCustomer = { id: t.users.id, email: t.users.email, name: t.users.name, company: t.users.company, phone: t.users.phone, locale: t.users.locale };

const isUniqueViolation = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
};

export function drizzleRepos(db: Executor): Repos {
  return {
    users: {
      async create(u) {
        const [row] = await db
          .insert(t.users)
          .values({ ...u, email: u.email.toLowerCase() })
          .onConflictDoNothing()
          .returning();
        return row ? toUser(row) : null;
      },
      async byId(id) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db.select().from(t.users).where(eq(t.users.id, n));
        return row ? toUser(row) : null;
      },
      async byEmail(email) {
        const [row] = await db.select().from(t.users).where(sql`lower(${t.users.email}) = ${email.toLowerCase()}`);
        return row ? { ...toUser(row), passwordHash: row.passwordHash } : null;
      },
      async updateProfile(id, p) {
        await db.update(t.users).set(p).where(eq(t.users.id, Number(id)));
      },
      async setPasswordHash(id, passwordHash) {
        await db.update(t.users).set({ passwordHash }).where(eq(t.users.id, Number(id)));
      },
      async markVerified(id, at) {
        await db.update(t.users).set({ emailVerifiedAt: sql`coalesce(${t.users.emailVerifiedAt}, ${at.toISOString()}::timestamptz)` }).where(eq(t.users.id, Number(id)));
      },
      async setRole(id, role) {
        await db.update(t.users).set({ role }).where(eq(t.users.id, Number(id)));
      },
      async setStripeCustomerId(id, stripeCustomerId) {
        await db.update(t.users).set({ stripeCustomerId }).where(eq(t.users.id, Number(id)));
      },
      async list() {
        const rows = await db
          .select({ u: t.users, orderCount: sql<number>`(SELECT count(*)::int FROM ${t.orders} WHERE ${t.orders.userId} = ${t.users.id})` })
          .from(t.users)
          .orderBy(desc(t.users.createdAt));
        return rows.map((r) => ({ ...toUser(r.u), orderCount: r.orderCount }));
      },
    },

    sessions: {
      async create(tokenHash, userId, expiresAt) {
        await db.insert(t.sessions).values({ tokenHash, userId: Number(userId), expiresAt });
      },
      async userByToken(tokenHash, now) {
        const [row] = await db
          .select({ u: t.users })
          .from(t.sessions)
          .innerJoin(t.users, eq(t.users.id, t.sessions.userId))
          .where(and(eq(t.sessions.tokenHash, tokenHash), gt(t.sessions.expiresAt, now)));
        return row ? toUser(row.u) : null;
      },
      async delete(tokenHash) {
        await db.delete(t.sessions).where(eq(t.sessions.tokenHash, tokenHash));
      },
      async deleteForUser(userId) {
        await db.delete(t.sessions).where(eq(t.sessions.userId, Number(userId)));
      },
    },

    emailTokens: {
      async create(tokenHash, userId, purpose, expiresAt) {
        await db.insert(t.emailTokens).values({ tokenHash, userId: Number(userId), purpose, expiresAt });
      },
      async consume(tokenHash, purpose, now) {
        const [row] = await db
          .update(t.emailTokens)
          .set({ usedAt: now })
          .where(and(eq(t.emailTokens.tokenHash, tokenHash), eq(t.emailTokens.purpose, purpose), isNull(t.emailTokens.usedAt), gt(t.emailTokens.expiresAt, now)))
          .returning({ userId: t.emailTokens.userId });
        return row ? String(row.userId) : null;
      },
    },

    offers: {
      async list(opts) {
        const rows = await db
          .select()
          .from(t.offers)
          .where(and(opts?.activeOnly ? eq(t.offers.active, true) : undefined, opts?.category ? eq(t.offers.category, opts.category) : undefined))
          .orderBy(asc(t.offers.position), asc(t.offers.id));
        return rows.map(toOffer);
      },
      async byId(id) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db.select().from(t.offers).where(eq(t.offers.id, n));
        return row ? toOffer(row) : null;
      },
      async bySlug(slug) {
        const [row] = await db.select().from(t.offers).where(eq(t.offers.slug, slug));
        return row ? toOffer(row) : null;
      },
      async create(o: OfferInput) {
        const [row] = await db.insert(t.offers).values(o).onConflictDoNothing().returning();
        return row ? toOffer(row) : null;
      },
      async update(id, o) {
        try {
          await db.update(t.offers).set({ ...o, updatedAt: new Date() }).where(eq(t.offers.id, Number(id)));
          return true;
        } catch (e) {
          if (isUniqueViolation(e)) return false;
          throw e;
        }
      },
    },

    orders: {
      async countLaunch() {
        const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.orders).where(and(eq(t.orders.launch, true), sql`${t.orders.status} <> 'cancelled'`));
        return r!.n;
      },
      async nextSequence() {
        const res = await db.execute<{ n: string }>(sql`SELECT nextval('shop.order_number') AS n`);
        return Number(res[0]!.n);
      },
      async create(o) {
        const [row] = await db
          .insert(t.orders)
          .values({ ...o, userId: Number(o.userId), offerId: Number(o.offerId) })
          .returning();
        return toOrder(row!);
      },
      async byId(id) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db.select().from(t.orders).where(eq(t.orders.id, n));
        return row ? toOrder(row) : null;
      },
      async withCustomer(id) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db.select({ o: t.orders, c: customerCols }).from(t.orders).innerJoin(t.users, eq(t.users.id, t.orders.userId)).where(eq(t.orders.id, n));
        return row ? toWithCustomer(row) : null;
      },
      async listByUser(userId) {
        const rows = await db.select().from(t.orders).where(eq(t.orders.userId, Number(userId))).orderBy(desc(t.orders.createdAt), desc(t.orders.id));
        return rows.map(toOrder);
      },
      async listAll(filter) {
        const rows = await db
          .select({ o: t.orders, c: customerCols })
          .from(t.orders)
          .innerJoin(t.users, eq(t.users.id, t.orders.userId))
          .where(filter?.status ? eq(t.orders.status, filter.status) : undefined)
          .orderBy(desc(t.orders.createdAt), desc(t.orders.id));
        return rows.map(toWithCustomer);
      },
      async update(id, patch: OrderPatch, expected) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db
          .update(t.orders)
          .set({ ...patch, updatedAt: new Date() })
          .where(expected ? and(eq(t.orders.id, n), eq(t.orders.status, expected)) : eq(t.orders.id, n))
          .returning();
        return row ? toOrder(row) : null;
      },
    },

    payments: {
      async create(p) {
        const [row] = await db
          .insert(t.payments)
          .values({ ...p, orderId: Number(p.orderId), milestoneId: p.milestoneId ? Number(p.milestoneId) : null })
          .returning();
        return toPayment(row!);
      },
      async bySession(sessionId) {
        const [row] = await db.select().from(t.payments).where(eq(t.payments.providerSessionId, sessionId));
        return row ? toPayment(row) : null;
      },
      async listByOrder(orderId) {
        const n = num(orderId);
        if (n === null) return [];
        const rows = await db.select().from(t.payments).where(eq(t.payments.orderId, n)).orderBy(asc(t.payments.createdAt), asc(t.payments.id));
        return rows.map(toPayment);
      },
      async openFor(orderId, kind, milestoneId) {
        const [row] = await db
          .select()
          .from(t.payments)
          .where(
            and(
              eq(t.payments.orderId, Number(orderId)),
              eq(t.payments.kind, kind),
              eq(t.payments.status, "pending"),
              milestoneId ? eq(t.payments.milestoneId, Number(milestoneId)) : isNull(t.payments.milestoneId),
            ),
          )
          .orderBy(desc(t.payments.id))
          .limit(1);
        return row ? toPayment(row) : null;
      },
      async update(id, patch) {
        await db.update(t.payments).set(patch).where(eq(t.payments.id, Number(id)));
      },
    },

    bookings: {
      async create(b) {
        try {
          const [row] = await db
            .insert(t.bookings)
            .values({ ...b, userId: Number(b.userId), offerId: b.offerId === null ? null : Number(b.offerId) })
            .returning();
          return toBooking(row!);
        } catch (e) {
          // Index unique : le créneau vient d'être pris par quelqu'un d'autre
          if (isUniqueViolation(e)) return null;
          throw e;
        }
      },
      async byId(id) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db.select({ b: t.bookings, c: bookingCustomer }).from(t.bookings).innerJoin(t.users, eq(t.users.id, t.bookings.userId)).where(eq(t.bookings.id, n));
        return row ? { ...toBooking(row.b), customer: { ...row.c, id: String(row.c.id) } } : null;
      },
      async listByUser(userId) {
        const rows = await db.select().from(t.bookings).where(eq(t.bookings.userId, Number(userId))).orderBy(desc(t.bookings.startsAt));
        return rows.map(toBooking);
      },
      async listFrom(from) {
        const rows = await db
          .select({ b: t.bookings, c: bookingCustomer })
          .from(t.bookings)
          .innerJoin(t.users, eq(t.users.id, t.bookings.userId))
          .where(gt(t.bookings.startsAt, from))
          .orderBy(asc(t.bookings.startsAt));
        return rows.map((r) => ({ ...toBooking(r.b), customer: { ...r.c, id: String(r.c.id) } }));
      },
      async takenBetween(from, to) {
        const rows = await db
          .select({ s: t.bookings.startsAt })
          .from(t.bookings)
          .where(and(eq(t.bookings.status, "booked"), gt(t.bookings.startsAt, new Date(from.getTime() - 864e5)), sql`${t.bookings.startsAt} < ${to.toISOString()}::timestamptz`));
        return rows.map((r) => r.s);
      },
      async setStatus(id, status) {
        await db.update(t.bookings).set({ status }).where(eq(t.bookings.id, Number(id)));
      },
      async countLaunch() {
        const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.bookings).where(and(eq(t.bookings.launch, true), sql`${t.bookings.status} <> 'cancelled'`));
        return r!.n;
      },
    },

    milestones: {
      async createMany(orderId, list) {
        if (!list.length) return [];
        const rows = await db
          .insert(t.orderMilestones)
          .values(list.map((m, i) => ({ orderId: Number(orderId), position: i + 1, label: m.label, pct: m.pct })))
          .returning();
        return rows.map(toMilestone).sort((a, b) => a.position - b.position);
      },
      async forOrder(orderId) {
        const n = num(orderId);
        if (n === null) return [];
        const rows = await db.select().from(t.orderMilestones).where(eq(t.orderMilestones.orderId, n)).orderBy(asc(t.orderMilestones.position));
        return rows.map(toMilestone);
      },
      async update(id, patch, expected) {
        const n = num(id);
        if (n === null) return null;
        const [row] = await db
          .update(t.orderMilestones)
          .set(patch)
          .where(and(eq(t.orderMilestones.id, n), eq(t.orderMilestones.status, expected)))
          .returning();
        return row ? toMilestone(row) : null;
      },
    },

    messages: {
      async add(orderId, author, body) {
        const [row] = await db.insert(t.orderMessages).values({ orderId: Number(orderId), author, body }).returning();
        return { ...row!, id: String(row!.id), orderId: String(row!.orderId) };
      },
      async forOrder(orderId) {
        const n = num(orderId);
        if (n === null) return [];
        const rows = await db.select().from(t.orderMessages).where(eq(t.orderMessages.orderId, n)).orderBy(asc(t.orderMessages.createdAt), asc(t.orderMessages.id));
        return rows.map((r) => ({ ...r, id: String(r.id), orderId: String(r.orderId) }));
      },
    },

    settings: {
      async get(): Promise<Settings> {
        const rows = await db.select().from(t.settings);
        const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
        for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
        return out as Settings;
      },
      async save(s) {
        for (const [key, value] of Object.entries(s)) {
          // Toujours en JSON : un réglage vide devient la valeur JSON null, pas un NULL SQL
          const json = sql`${JSON.stringify(value ?? null)}::jsonb`;
          await db
            .insert(t.settings)
            .values({ key, value: json })
            .onConflictDoUpdate({ target: t.settings.key, set: { value: json, updatedAt: new Date() } });
        }
      },
    },

    jobs: {
      async enqueue(kind, orderId, payload = {}) {
        await db.insert(t.jobs).values({ kind, orderId: orderId === null ? null : Number(orderId), payload });
      },
    },

    audit: {
      async record(e) {
        await db.insert(t.audit).values({
          actorId: e.actorId === null ? null : Number(e.actorId),
          orderId: e.orderId === null ? null : Number(e.orderId),
          action: e.action,
          data: e.data ?? {},
        });
      },
      async forOrder(orderId) {
        const n = num(orderId);
        if (n === null) return [];
        const rows = await db.select().from(t.audit).where(eq(t.audit.orderId, n)).orderBy(asc(t.audit.at), asc(t.audit.id));
        return rows.map((r) => ({
          actorId: r.actorId === null ? null : String(r.actorId),
          orderId: String(r.orderId),
          action: r.action,
          data: r.data as Record<string, unknown>,
          at: r.at,
        }));
      },
      async orderIdsBy(actorId, action) {
        const n = num(actorId);
        if (n === null) return [];
        const rows = await db
          .selectDistinct({ orderId: t.audit.orderId })
          .from(t.audit)
          .where(and(eq(t.audit.actorId, n), eq(t.audit.action, action)));
        return rows.filter((r) => r.orderId !== null).map((r) => String(r.orderId));
      },
    },

    events: {
      async claim(id) {
        const rows = await db.insert(t.stripeEvents).values({ id }).onConflictDoNothing().returning({ id: t.stripeEvents.id });
        return rows.length === 1;
      },
    },
  };
}

export function drizzleTransactor(db: Db): Transactor {
  return (fn) => db.transaction((tx) => fn(drizzleRepos(tx)));
}
