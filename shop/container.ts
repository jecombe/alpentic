// Racine de composition : le seul endroit qui choisit les adaptateurs réels.
// L'application Next (adaptateur entrant) ne parle qu'aux cas d'usage, avec ces dépendances.
import Stripe from "stripe";
import { createDb, runMigrations, type Db } from "./adapters/drizzle/client.ts";
import * as schema from "./adapters/drizzle/schema.ts";
import { drizzleRepos, drizzleTransactor } from "./adapters/drizzle/repositories.ts";
import { drizzleSalesTeam } from "./adapters/drizzle/sales-team.ts";
import { consoleMailer, resendMailer } from "./adapters/mail/resend.ts";
import { memoryRateLimiter } from "./adapters/security/rate-limiter.ts";
import { scryptHasher } from "./adapters/security/scrypt.ts";
import { randomTokens } from "./adapters/security/tokens.ts";
import { stripeGateway, stripeWebhookParser } from "./adapters/stripe/gateway.ts";
import { systemClock } from "./adapters/system/clock.ts";
import { ShopError } from "./domain/errors.ts";
import type { Deps, PaymentGateway, WebhookParser } from "./ports/index.ts";

type Container = { deps: Deps; db: Db; close: () => Promise<void>; parseWebhook: WebhookParser | null; ready: Promise<void> };

const g = globalThis as unknown as { __shop?: Container; __shopSchema?: typeof schema };

// Sans clé Stripe (développement), toute tentative de paiement échoue proprement
const noPayments: PaymentGateway = {
  async ensureCustomer() {
    throw new ShopError("payment_unavailable");
  },
  async createCheckout() {
    throw new ShopError("payment_unavailable");
  },
  async openCheckoutUrl() {
    return null;
  },
};

function build(): Container {
  const env = process.env;
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL manquant");
  const { db, close } = createDb(env.DATABASE_URL);
  const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2 }) : null;
  const adminEmails = (env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

  const deps: Deps = {
    repos: drizzleRepos(db),
    tx: drizzleTransactor(db),
    hasher: scryptHasher(),
    tokens: randomTokens,
    payments: stripe ? stripeGateway(stripe) : noPayments,
    mailer: env.RESEND_API_KEY ? resendMailer(env.RESEND_API_KEY, env.SHOP_FROM_EMAIL ?? "Alpentic <compte@alpentic.com>") : consoleMailer,
    clock: systemClock,
    // 10 essais par quart d'heure et par clé (adresse e-mail, IP…)
    limiter: memoryRateLimiter(10, 15 * 60e3),
    sales: drizzleSalesTeam(db),
    config: {
      baseUrl: (env.PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
      adminEmails,
      notifyEmail: env.SHOP_NOTIFY_EMAIL ?? adminEmails[0] ?? "contact@alpentic.com",
    },
  };
  const parseWebhook = stripe && env.STRIPE_WEBHOOK_SECRET ? stripeWebhookParser(stripe, env.STRIPE_WEBHOOK_SECRET) : null;
  return { deps, db, close, parseWebhook, ready: runMigrations(db) };
}

// Ouvert au premier usage, jamais pendant `next build`
// En développement, un rechargement à chaud du schéma reconstruit tout (sinon les requêtes
// garderaient l'ancien schéma, sans les nouvelles colonnes)
export function container(): Container {
  if (g.__shop && g.__shopSchema !== schema) {
    void g.__shop.close?.().catch(() => {});
    g.__shop = undefined;
  }
  g.__shop ??= build();
  g.__shopSchema = schema;
  return g.__shop;
}

export async function shop(): Promise<Deps> {
  const c = container();
  await c.ready;
  return c.deps;
}
