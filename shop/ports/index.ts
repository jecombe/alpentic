// Ports : ce dont les cas d'usage ont besoin, sans dire comment c'est fait.
// Implémentations réelles dans shop/adapters, faux en mémoire dans shop/testing.
import type { Booking, BookingStatus } from "../domain/booking.ts";
import type { MessageAuthor, OrderMessage } from "../domain/message.ts";
import type { Offer, OfferInput } from "../domain/offer.ts";
import type { DomainMode, Order, OrderStatus, PaymentKind } from "../domain/order.ts";
import type { Payment, PaymentEvent, PaymentStatus } from "../domain/payment.ts";
import type { Settings } from "../domain/settings.ts";
import type { Quoter } from "../domain/sales.ts";
import type { CustomerKind, Locale, Profile, Role, User } from "../domain/user.ts";
import type { Milestone, MilestoneInput, MilestoneStatus } from "../domain/milestone.ts";

// ── Persistance ───────────────────────────────────────────────

export type NewUser = Profile & { email: string; passwordHash: string };

export interface UserRepository {
  // null si l'adresse est déjà prise
  create(u: NewUser): Promise<User | null>;
  byId(id: string): Promise<User | null>;
  byEmail(email: string): Promise<(User & { passwordHash: string }) | null>;
  updateProfile(id: string, p: Profile): Promise<void>;
  setPasswordHash(id: string, hash: string): Promise<void>;
  markVerified(id: string, at: Date): Promise<void>;
  setRole(id: string, role: Role): Promise<void>;
  setStripeCustomerId(id: string, customerId: string): Promise<void>;
  list(): Promise<(User & { orderCount: number })[]>;
}

export interface SessionRepository {
  create(tokenHash: string, userId: string, expiresAt: Date): Promise<void>;
  userByToken(tokenHash: string, now: Date): Promise<User | null>;
  delete(tokenHash: string): Promise<void>;
  deleteForUser(userId: string): Promise<void>;
}

export type TokenPurpose = "verify" | "reset";

export interface EmailTokenRepository {
  create(tokenHash: string, userId: string, purpose: TokenPurpose, expiresAt: Date): Promise<void>;
  // Usage unique : renvoie l'utilisateur et marque le jeton utilisé
  consume(tokenHash: string, purpose: TokenPurpose, now: Date): Promise<string | null>;
}

export interface OfferRepository {
  list(opts?: { activeOnly?: boolean; category?: Offer["category"] }): Promise<Offer[]>;
  byId(id: string): Promise<Offer | null>;
  bySlug(slug: string): Promise<Offer | null>;
  create(o: OfferInput): Promise<Offer | null>; // null si le slug existe
  update(id: string, o: OfferInput): Promise<boolean>; // false si le slug existe
}

export type NewOrder = Omit<Order, "id" | "createdAt" | "updatedAt" | "deliveredAt" | "completedAt" | "cancelledAt" | "previewUrl" | "adminNote">;
export type OrderPatch = Partial<Pick<Order, "status" | "priceCents" | "depositPct" | "previewUrl" | "adminNote" | "deliveredAt" | "completedAt" | "cancelledAt" | "domainMode" | "domain" | "termsAcceptedAt" | "withdrawalWaiverAt">>;
export type OrderWithCustomer = Order & { customer: Pick<User, "id" | "email" | "name" | "kind" | "company" | "phone" | "locale"> };

export interface OrderRepository {
  nextSequence(): Promise<number>;
  // Commandes passées au prix de lancement et non annulées (places de l'offre déjà prises)
  countLaunch(): Promise<number>;
  create(o: NewOrder): Promise<Order>;
  byId(id: string): Promise<Order | null>;
  withCustomer(id: string): Promise<OrderWithCustomer | null>;
  listByUser(userId: string): Promise<Order[]>;
  listAll(filter?: { status?: OrderStatus }): Promise<OrderWithCustomer[]>;
  // Mise à jour conditionnelle : n'agit que si le statut est encore `expected` (évite les courses)
  update(id: string, patch: OrderPatch, expected?: OrderStatus): Promise<Order | null>;
}

export type NewPayment = { orderId: string; kind: PaymentKind; amountCents: number; providerSessionId: string; milestoneId?: string | null };

export interface PaymentRepository {
  create(p: NewPayment): Promise<Payment>;
  bySession(sessionId: string): Promise<Payment | null>;
  listByOrder(orderId: string): Promise<Payment[]>;
  // Dernier paiement en attente pour cette étape (pour réutiliser une page de paiement encore ouverte)
  openFor(orderId: string, kind: PaymentKind, milestoneId?: string | null): Promise<Payment | null>;
  update(id: string, patch: Partial<Pick<Payment, "status" | "providerPaymentId" | "providerInvoiceId" | "paidAt">>): Promise<void>;
}

export type NewBooking = Omit<Booking, "id" | "createdAt" | "status">;
export type BookingWithCustomer = Booking & { customer: Pick<User, "id" | "email" | "name" | "company" | "phone" | "locale"> };

export interface BookingRepository {
  // null si le créneau vient d'être pris (deux réservations simultanées)
  create(b: NewBooking): Promise<Booking | null>;
  byId(id: string): Promise<BookingWithCustomer | null>;
  listByUser(userId: string): Promise<Booking[]>;
  // Rendez-vous à venir (et ceux du jour), pour l'admin
  listFrom(from: Date): Promise<BookingWithCustomer[]>;
  // Débuts des créneaux déjà réservés dans l'intervalle
  takenBetween(from: Date, to: Date): Promise<Date[]>;
  setStatus(id: string, status: BookingStatus): Promise<void>;
  countLaunch(): Promise<number>;
}

export interface MilestoneRepository {
  createMany(orderId: string, list: MilestoneInput[]): Promise<Milestone[]>;
  forOrder(orderId: string): Promise<Milestone[]>;
  // Mise à jour conditionnelle : n'agit que si l'étape est encore dans le statut `expected`
  update(id: string, patch: Partial<Pick<Milestone, "status" | "readyAt" | "paidAt">>, expected: MilestoneStatus): Promise<Milestone | null>;
}

export interface MessageRepository {
  add(orderId: string, author: MessageAuthor, body: string): Promise<OrderMessage>;
  forOrder(orderId: string): Promise<OrderMessage[]>;
}

export interface SettingsRepository {
  get(): Promise<Settings>;
  save(s: Settings): Promise<void>;
}

export type JobKind = "instance.create" | "instance.go_live" | "instance.destroy" | "domain.purchase";

export interface JobQueue {
  enqueue(kind: JobKind, orderId: string | null, payload?: Record<string, unknown>): Promise<void>;
}

export type AuditEntry = { actorId: string | null; orderId: string | null; action: string; data?: Record<string, unknown> };

export interface AuditLog {
  record(e: AuditEntry): Promise<void>;
  forOrder(orderId: string): Promise<(AuditEntry & { at: Date })[]>;
  // Commandes sur lesquelles cette personne a fait cette action (ex. les devis d'un commercial)
  orderIdsBy(actorId: string, action: string): Promise<string[]>;
}

// Webhooks déjà traités : true si l'événement est nouveau
export interface ProcessedEvents {
  claim(eventId: string): Promise<boolean>;
}

export type Repos = {
  users: UserRepository;
  sessions: SessionRepository;
  emailTokens: EmailTokenRepository;
  offers: OfferRepository;
  orders: OrderRepository;
  payments: PaymentRepository;
  messages: MessageRepository;
  milestones: MilestoneRepository;
  bookings: BookingRepository;
  settings: SettingsRepository;
  jobs: JobQueue;
  audit: AuditLog;
  events: ProcessedEvents;
};

// Exécute fn dans une transaction : tout ou rien
export type Transactor = <T>(fn: (r: Repos) => Promise<T>) => Promise<T>;

// ── Services externes ─────────────────────────────────────────

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  generate(): { token: string; hash: string };
  hash(token: string): string;
}

export type CheckoutRequest = {
  customerId: string;
  orderId: string;
  orderNumber: string;
  kind: PaymentKind;
  amountCents: number;
  description: string;
  locale: Locale;
  successUrl: string;
  cancelUrl: string;
};

export interface PaymentGateway {
  ensureCustomer(u: Pick<User, "id" | "email" | "name" | "company" | "kind" | "stripeCustomerId" | "locale">): Promise<string>;
  createCheckout(r: CheckoutRequest): Promise<{ sessionId: string; url: string }>;
  // URL d'une page de paiement encore valide, sinon null
  openCheckoutUrl(sessionId: string): Promise<string | null>;
}

export type WebhookParser = (rawBody: string, signature: string) => PaymentEvent | null;

export type Mail = { to: string; subject: string; text: string; replyTo?: string };

// L'équipe commerciale, gérée dans le tableau de bord de prospection (même base, schéma public).
// null si personne n'a le droit de faire des devis avec cette adresse (ou s'il est désactivé).
export interface SalesTeam {
  quoterByEmail(email: string): Promise<Quoter | null>;
}

export interface Mailer {
  send(m: Mail): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface RateLimiter {
  // false si la limite est atteinte
  hit(key: string): boolean;
  reset(key: string): void;
}

export type AppConfig = {
  baseUrl: string;
  adminEmails: string[];
  notifyEmail: string;
};

export type Deps = {
  repos: Repos;
  tx: Transactor;
  hasher: PasswordHasher;
  tokens: TokenService;
  payments: PaymentGateway;
  mailer: Mailer;
  clock: Clock;
  limiter: RateLimiter;
  sales: SalesTeam;
  config: AppConfig;
};

export type { CustomerKind, DomainMode };
export type { PaymentStatus };
