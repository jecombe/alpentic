// Implémentations en mémoire de tous les ports : les tests unitaires des cas d'usage
// tournent sans base, sans Stripe, sans e-mail, en quelques millisecondes.
import type { Milestone } from "../domain/milestone.ts";
import { DEFAULT_SETTINGS, type Settings } from "../domain/settings.ts";
import type { Offer } from "../domain/offer.ts";
import type { Order } from "../domain/order.ts";
import type { Booking } from "../domain/booking.ts";
import type { OrderMessage } from "../domain/message.ts";
import type { Payment } from "../domain/payment.ts";
import type { User } from "../domain/user.ts";
import type {
  AppConfig,
  AuditEntry,
  CheckoutRequest,
  Clock,
  Deps,
  JobKind,
  Mail,
  PasswordHasher,
  PaymentGateway,
  RateLimiter,
  Repos,
  SalesTeam,
  TokenPurpose,
  TokenService,
} from "../ports/index.ts";

type State = {
  seq: number;
  users: (User & { passwordHash: string })[];
  sessions: { hash: string; userId: string; expiresAt: Date }[];
  tokens: { hash: string; userId: string; purpose: TokenPurpose; expiresAt: Date; usedAt: Date | null }[];
  offers: Offer[];
  orders: Order[];
  payments: Payment[];
  milestones: Milestone[];
  messages: OrderMessage[];
  bookings: Booking[];
  settings: Settings;
  jobs: { kind: JobKind; orderId: string | null; payload: Record<string, unknown> }[];
  audit: (AuditEntry & { at: Date })[];
  events: string[];
  orderSeq: number;
};

const emptyState = (): State => ({
  seq: 0,
  users: [],
  sessions: [],
  tokens: [],
  offers: [],
  orders: [],
  payments: [],
  milestones: [],
  messages: [],
  bookings: [],
  settings: structuredClone(DEFAULT_SETTINGS),
  jobs: [],
  audit: [],
  events: [],
  orderSeq: 0,
});

export function memoryRepos(clock: Clock): { repos: Repos; state: State; tx: Deps["tx"] } {
  let s = emptyState();
  const id = () => String(++s.seq);
  const strip = <T extends { passwordHash?: string }>(u: T) => {
    const { passwordHash: _, ...rest } = u;
    return structuredClone(rest);
  };

  const repos: Repos = {
    users: {
      async create(u) {
        if (s.users.some((x) => x.email === u.email.toLowerCase())) return null;
        const user = { ...u, email: u.email.toLowerCase(), id: id(), role: "client" as const, emailVerifiedAt: null, stripeCustomerId: null, createdAt: clock.now() };
        s.users.push(user);
        return strip(user) as User;
      },
      async byId(uid) {
        const u = s.users.find((x) => x.id === uid);
        return u ? (strip(u) as User) : null;
      },
      async byEmail(email) {
        const u = s.users.find((x) => x.email === email.toLowerCase());
        return u ? structuredClone(u) : null;
      },
      async updateProfile(uid, p) {
        Object.assign(s.users.find((x) => x.id === uid)!, p);
      },
      async setPasswordHash(uid, hash) {
        s.users.find((x) => x.id === uid)!.passwordHash = hash;
      },
      async markVerified(uid, at) {
        const u = s.users.find((x) => x.id === uid)!;
        u.emailVerifiedAt ??= at;
      },
      async setRole(uid, role) {
        s.users.find((x) => x.id === uid)!.role = role;
      },
      async setStripeCustomerId(uid, cid) {
        s.users.find((x) => x.id === uid)!.stripeCustomerId = cid;
      },
      async list() {
        return s.users.map((u) => ({ ...(strip(u) as User), orderCount: s.orders.filter((o) => o.userId === u.id).length }));
      },
    },
    sessions: {
      async create(hash, userId, expiresAt) {
        s.sessions.push({ hash, userId, expiresAt });
      },
      async userByToken(hash, now) {
        const ses = s.sessions.find((x) => x.hash === hash && x.expiresAt > now);
        return ses ? repos.users.byId(ses.userId) : null;
      },
      async delete(hash) {
        s.sessions = s.sessions.filter((x) => x.hash !== hash);
      },
      async deleteForUser(userId) {
        s.sessions = s.sessions.filter((x) => x.userId !== userId);
      },
    },
    emailTokens: {
      async create(hash, userId, purpose, expiresAt) {
        s.tokens.push({ hash, userId, purpose, expiresAt, usedAt: null });
      },
      async consume(hash, purpose, now) {
        const t = s.tokens.find((x) => x.hash === hash && x.purpose === purpose && !x.usedAt && x.expiresAt > now);
        if (!t) return null;
        t.usedAt = now;
        return t.userId;
      },
    },
    offers: {
      async list(opts) {
        return structuredClone(s.offers.filter((o) => (!opts?.activeOnly || o.active) && (!opts?.category || o.category === opts.category)).sort((a, b) => a.position - b.position));
      },
      async byId(oid) {
        return structuredClone(s.offers.find((o) => o.id === oid) ?? null);
      },
      async bySlug(slug) {
        return structuredClone(s.offers.find((o) => o.slug === slug) ?? null);
      },
      async create(o) {
        if (s.offers.some((x) => x.slug === o.slug)) return null;
        const offer = { ...o, id: id() };
        s.offers.push(offer);
        return structuredClone(offer);
      },
      async update(oid, o) {
        if (s.offers.some((x) => x.slug === o.slug && x.id !== oid)) return false;
        Object.assign(s.offers.find((x) => x.id === oid)!, o);
        return true;
      },
    },
    orders: {
      async countLaunch() {
        return s.orders.filter((o) => o.launch && o.status !== "cancelled").length;
      },
      async nextSequence() {
        return ++s.orderSeq;
      },
      async create(o) {
        const now = clock.now();
        const order: Order = { ...o, id: id(), previewUrl: null, adminNote: "", deliveredAt: null, completedAt: null, cancelledAt: null, createdAt: now, updatedAt: now };
        s.orders.push(order);
        return structuredClone(order);
      },
      async byId(oid) {
        return structuredClone(s.orders.find((o) => o.id === oid) ?? null);
      },
      async withCustomer(oid) {
        const o = s.orders.find((x) => x.id === oid);
        if (!o) return null;
        const u = s.users.find((x) => x.id === o.userId)!;
        return structuredClone({ ...o, customer: { id: u.id, email: u.email, name: u.name, kind: u.kind, company: u.company, phone: u.phone, locale: u.locale } });
      },
      async listByUser(userId) {
        return structuredClone(s.orders.filter((o) => o.userId === userId).reverse());
      },
      async listAll(filter) {
        const list = s.orders.filter((o) => !filter?.status || o.status === filter.status).reverse();
        return Promise.all(list.map((o) => repos.orders.withCustomer(o.id))) as never;
      },
      async update(oid, patch, expected) {
        const o = s.orders.find((x) => x.id === oid);
        if (!o || (expected && o.status !== expected)) return null;
        Object.assign(o, patch, { updatedAt: clock.now() });
        return structuredClone(o);
      },
    },
    payments: {
      async create(p) {
        const pay: Payment = { ...p, milestoneId: p.milestoneId ?? null, id: id(), status: "pending", providerPaymentId: null, providerInvoiceId: null, paidAt: null, createdAt: clock.now() };
        s.payments.push(pay);
        return structuredClone(pay);
      },
      async bySession(sid) {
        return structuredClone(s.payments.find((p) => p.providerSessionId === sid) ?? null);
      },
      async listByOrder(oid) {
        return structuredClone(s.payments.filter((p) => p.orderId === oid));
      },
      async openFor(oid, kind, milestoneId) {
        const list = s.payments.filter((p) => p.orderId === oid && p.kind === kind && p.status === "pending" && p.milestoneId === (milestoneId ?? null));
        return structuredClone(list.at(-1) ?? null);
      },
      async update(pid, patch) {
        Object.assign(s.payments.find((p) => p.id === pid)!, patch);
      },
    },
    bookings: {
      async create(b) {
        // Comme l'index unique en base : un créneau réservé ne peut l'être une deuxième fois
        if (s.bookings.some((x) => x.status === "booked" && x.startsAt.getTime() === b.startsAt.getTime())) return null;
        const booking: Booking = { ...b, id: id(), status: "booked", createdAt: clock.now() };
        s.bookings.push(booking);
        return structuredClone(booking);
      },
      async byId(bid) {
        const b = s.bookings.find((x) => x.id === bid);
        if (!b) return null;
        const u = s.users.find((x) => x.id === b.userId)!;
        return structuredClone({ ...b, customer: { id: u.id, email: u.email, name: u.name, company: u.company, phone: u.phone, locale: u.locale } });
      },
      async listByUser(userId) {
        return structuredClone(s.bookings.filter((b) => b.userId === userId).sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime()));
      },
      async listFrom(from) {
        const list = s.bookings.filter((b) => b.startsAt > from).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
        return Promise.all(list.map((b) => repos.bookings.byId(b.id))) as never;
      },
      async takenBetween(from, to) {
        return s.bookings.filter((b) => b.status === "booked" && b.startsAt.getTime() > from.getTime() - 864e5 && b.startsAt < to).map((b) => new Date(b.startsAt));
      },
      async setStatus(bid, status) {
        s.bookings.find((x) => x.id === bid)!.status = status;
      },
      async countLaunch() {
        return s.bookings.filter((b) => b.launch && b.status !== "cancelled").length;
      },
    },
    milestones: {
      async createMany(orderId, list) {
        const made = list.map((m, i): Milestone => ({ id: id(), orderId, position: i + 1, label: m.label, pct: m.pct, status: "pending", readyAt: null, paidAt: null }));
        s.milestones.push(...made);
        return structuredClone(made);
      },
      async forOrder(orderId) {
        return structuredClone(s.milestones.filter((m) => m.orderId === orderId).sort((a, b) => a.position - b.position));
      },
      async update(mid, patch, expected) {
        const m = s.milestones.find((x) => x.id === mid && x.status === expected);
        if (!m) return null;
        Object.assign(m, patch);
        return structuredClone(m);
      },
    },
    messages: {
      async add(orderId, author, body) {
        const m: OrderMessage = { id: id(), orderId, author, body, createdAt: clock.now() };
        s.messages.push(m);
        return structuredClone(m);
      },
      async forOrder(orderId) {
        return structuredClone(s.messages.filter((m) => m.orderId === orderId));
      },
    },
    settings: {
      async get() {
        return structuredClone(s.settings);
      },
      async save(v) {
        s.settings = { ...v };
      },
    },
    jobs: {
      async enqueue(kind, orderId, payload = {}) {
        s.jobs.push({ kind, orderId, payload });
      },
    },
    audit: {
      async record(e) {
        s.audit.push({ ...e, at: clock.now() });
      },
      async forOrder(oid) {
        return s.audit.filter((a) => a.orderId === oid);
      },
      async orderIdsBy(actorId, action) {
        return [...new Set(s.audit.filter((a) => a.actorId === actorId && a.action === action && a.orderId !== null).map((a) => a.orderId!))];
      },
    },
    events: {
      async claim(eid) {
        if (s.events.includes(eid)) return false;
        s.events.push(eid);
        return true;
      },
    },
  };

  // Transaction : on restaure l'état si fn échoue, comme un ROLLBACK
  const tx: Deps["tx"] = async (fn) => {
    const snapshot = structuredClone(s);
    try {
      return await fn(repos);
    } catch (e) {
      s = snapshot;
      throw e;
    }
  };

  return {
    repos,
    tx,
    get state() {
      return s;
    },
  };
}

export class FakeClock implements Clock {
  t: Date;
  constructor(t = new Date("2026-12-03T10:00:00Z")) {
    this.t = t;
  }
  now() {
    return new Date(this.t);
  }
  advance(ms: number) {
    this.t = new Date(this.t.getTime() + ms);
  }
}

// Hachage lisible : suffisant pour vérifier la logique, sans le coût de scrypt
export const fakeHasher: PasswordHasher = {
  async hash(p) {
    return `hashed:${p}`;
  },
  async verify(p, h) {
    return h === `hashed:${p}`;
  },
};

export function fakeTokens(): TokenService & { last: string | null } {
  let n = 0;
  const svc = {
    last: null as string | null,
    generate() {
      const token = `tok${++n}`;
      svc.last = token;
      return { token, hash: `h(${token})` };
    },
    hash: (t: string) => `h(${t})`,
  };
  return svc;
}

export class FakeGateway implements PaymentGateway {
  customers = 0;
  checkouts: (CheckoutRequest & { sessionId: string })[] = [];
  open = new Set<string>();
  async ensureCustomer() {
    return `cus_${++this.customers}`;
  }
  async createCheckout(r: CheckoutRequest) {
    const sessionId = `cs_${this.checkouts.length + 1}`;
    this.checkouts.push({ ...r, sessionId });
    this.open.add(sessionId);
    return { sessionId, url: `https://pay.test/${sessionId}` };
  }
  async openCheckoutUrl(sid: string) {
    return this.open.has(sid) ? `https://pay.test/${sid}` : null;
  }
}

export class FakeMailer {
  sent: Mail[] = [];
  async send(m: Mail) {
    this.sent.push(m);
  }
  to(addr: string) {
    return this.sent.filter((m) => m.to === addr);
  }
}

export class FakeLimiter implements RateLimiter {
  counts = new Map<string, number>();
  max: number;
  constructor(max = 5) {
    this.max = max;
  }
  hit(k: string) {
    const n = (this.counts.get(k) ?? 0) + 1;
    this.counts.set(k, n);
    return n <= this.max;
  }
  reset(k: string) {
    this.counts.delete(k);
  }
}

// Équipe commerciale de test : adresse → nom des commerciaux qui ont le droit « devis »
export class FakeSalesTeam implements SalesTeam {
  quoters = new Map<string, string>();
  async quoterByEmail(email: string) {
    const name = this.quoters.get(email.trim().toLowerCase());
    return name ? { name } : null;
  }
}

export const testConfig: AppConfig = { baseUrl: "https://alpentic.test", adminEmails: ["jeremy@alpentic.test"], notifyEmail: "jeremy@alpentic.test" };

export function testDeps(overrides: Partial<Deps> = {}) {
  const clock = new FakeClock();
  const mem = memoryRepos(clock);
  const gateway = new FakeGateway();
  const mailer = new FakeMailer();
  const tokens = fakeTokens();
  const limiter = new FakeLimiter();
  const sales = new FakeSalesTeam();
  const deps: Deps = {
    repos: mem.repos,
    tx: mem.tx,
    hasher: fakeHasher,
    tokens,
    payments: gateway,
    mailer,
    clock,
    limiter,
    sales,
    config: testConfig,
    ...overrides,
  };
  return { deps, mem, clock, gateway, mailer, tokens, limiter, sales };
}
