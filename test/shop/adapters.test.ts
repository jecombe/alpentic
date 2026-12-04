import { describe, it } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { stripeGateway, stripeWebhookParser, toPaymentEvent } from "../../shop/adapters/stripe/gateway.ts";
import { scryptHasher } from "../../shop/adapters/security/scrypt.ts";
import { randomTokens } from "../../shop/adapters/security/tokens.ts";
import { memoryRateLimiter } from "../../shop/adapters/security/rate-limiter.ts";

const stripe = new Stripe("sk_test_factice");
const secret = "whsec_test";

const sessionEvent = (type: string, session: Record<string, unknown>) => ({
  id: "evt_1",
  object: "event",
  type,
  data: { object: { id: "cs_1", object: "checkout.session", amount_total: 29700, payment_intent: "pi_1", invoice: "in_1", payment_status: "paid", ...session } },
});

describe("Stripe", () => {
  it("vérifie la signature du webhook", () => {
    const parse = stripeWebhookParser(stripe, secret);
    const payload = JSON.stringify(sessionEvent("checkout.session.completed", {}));
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    assert.deepEqual(parse(payload, header), { id: "evt_1", type: "paid", sessionId: "cs_1", paymentId: "pi_1", invoiceId: "in_1", amountCents: 29700 });
    // Signature d'un autre secret, ou corps modifié : refusé
    assert.throws(() => parse(payload, stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_autre" })));
    assert.throws(() => parse(payload.replace("29700", "1"), header));
  });

  it("traduit les événements de paiement", () => {
    const ev = (type: string, s: Record<string, unknown> = {}) => toPaymentEvent(sessionEvent(type, s) as unknown as Stripe.Event);
    assert.equal(ev("checkout.session.completed")!.type, "paid");
    assert.equal(ev("checkout.session.completed", { payment_status: "unpaid" })!.type, "processing");
    assert.equal(ev("checkout.session.async_payment_succeeded")!.type, "paid");
    assert.equal(ev("checkout.session.async_payment_failed")!.type, "failed");
    assert.equal(ev("checkout.session.expired")!.type, "expired");
    assert.equal(ev("checkout.session.completed", { payment_intent: { id: "pi_obj" } })!.paymentId, "pi_obj");
    assert.equal(ev("customer.created"), null);
  });
});

describe("Stripe mal configuré", () => {
  it("une clé refusée par Stripe devient « paiement indisponible » pour le client", async () => {
    // Client Stripe dont les appels HTTP répondent 401, comme avec une clé invalide
    const http = Stripe.createFetchHttpClient(async () =>
      new Response(JSON.stringify({ error: { type: "invalid_request_error", message: "Invalid API Key provided" } }), { status: 401, headers: { "content-type": "application/json" } }),
    );
    const gateway = stripeGateway(new Stripe("sk_test_invalide", { httpClient: http, maxNetworkRetries: 0 }));
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...a: unknown[]) => void errors.push(a);
    try {
      await assert.rejects(
        gateway.ensureCustomer({ id: "1", email: "a@b.fr", name: "A", company: null, kind: "pro", stripeCustomerId: null, locale: "fr" }),
        (e: unknown) => (e as { code?: string }).code === "payment_unavailable",
      );
    } finally {
      console.error = original;
    }
    assert.equal(errors.length, 1, "la vraie raison est journalisée pour Jérémy");
  });
});

describe("sécurité", () => {
  it("scrypt : vérifie le bon mot de passe, sel différent à chaque fois", async () => {
    const h = scryptHasher({ N: 2 ** 10, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const a = await h.hash("motdepasse-solide");
    const b = await h.hash("motdepasse-solide");
    assert.notEqual(a, b);
    assert.match(a, /^scrypt\$1024\$8\$1\$/);
    assert.ok(await h.verify("motdepasse-solide", a));
    assert.ok(!(await h.verify("motdepasse-solidE", a)));
    assert.ok(!(await h.verify("x", "pas-un-hash")));
  });

  it("jetons : aléatoires, et l'empreinte ne révèle pas le jeton", () => {
    const a = randomTokens.generate();
    const b = randomTokens.generate();
    assert.notEqual(a.token, b.token);
    assert.equal(a.token.length, 43);
    assert.equal(randomTokens.hash(a.token), a.hash);
    assert.notEqual(a.hash, a.token);
  });

  it("limiteur : bloque au-delà du maximum, puis rouvre après la fenêtre", () => {
    let t = 0;
    const l = memoryRateLimiter(3, 1000, () => t);
    assert.deepEqual([l.hit("k"), l.hit("k"), l.hit("k"), l.hit("k")], [true, true, true, false]);
    assert.ok(l.hit("autre"));
    t = 1001;
    assert.ok(l.hit("k"));
    l.reset("k");
  });
});
