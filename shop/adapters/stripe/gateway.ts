import Stripe from "stripe";
import { ShopError } from "../../domain/errors.ts";
import type { PaymentEvent } from "../../domain/payment.ts";
import type { CheckoutRequest, PaymentGateway, WebhookParser } from "../../ports/index.ts";

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

// Stripe mal configuré (clé invalide, droits manquants) ou injoignable : pour le client, le paiement
// n'est simplement pas disponible ; la vraie raison part dans les logs pour Jérémy.
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Stripe.errors.StripeAuthenticationError || e instanceof Stripe.errors.StripePermissionError || e instanceof Stripe.errors.StripeConnectionError) {
      console.error(`Stripe indisponible (${e.type}) : ${e.message}`);
      throw new ShopError("payment_unavailable");
    }
    throw e;
  }
}

export function stripeGateway(stripe: Stripe): PaymentGateway {
  return {
    async ensureCustomer(u) {
      if (u.stripeCustomerId) return u.stripeCustomerId;
      const c = await guard(() => stripe.customers.create(
        {
          email: u.email,
          name: u.kind === "pro" && u.company ? u.company : u.name,
          preferred_locales: [u.locale],
          metadata: { user_id: u.id, contact: u.name },
        },
        // Deux clics rapprochés ne créent pas deux clients
        { idempotencyKey: `customer-${u.id}` },
      ));
      return c.id;
    },

    async createCheckout(r: CheckoutRequest) {
      const metadata = { order_id: r.orderId, order_number: r.orderNumber, kind: r.kind };
      const s = await guard(() => stripe.checkout.sessions.create({
        mode: "payment",
        customer: r.customerId,
        client_reference_id: r.orderId,
        locale: r.locale,
        line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: r.amountCents, product_data: { name: r.description } } }],
        metadata,
        payment_intent_data: { metadata, description: `${r.orderNumber} · ${r.description}` },
        // Facture Stripe envoyée au client et visible dans son espace
        invoice_creation: { enabled: true, invoice_data: { metadata, description: r.description } },
        billing_address_collection: "required",
        customer_update: { address: "auto", name: "auto" },
        tax_id_collection: { enabled: true },
        success_url: r.successUrl,
        cancel_url: r.cancelUrl,
      }));
      if (!s.url) throw new Error("Stripe n'a pas renvoyé d'URL de paiement");
      return { sessionId: s.id, url: s.url };
    },

    async openCheckoutUrl(sessionId) {
      try {
        const s = await stripe.checkout.sessions.retrieve(sessionId);
        return s.status === "open" && s.url ? s.url : null;
      } catch {
        return null;
      }
    },
  };
}

// Vérifie la signature et traduit l'événement Stripe en événement de paiement du domaine.
// Lève une erreur si la signature est fausse ; renvoie null pour les événements qui ne nous concernent pas.
export function stripeWebhookParser(stripe: Stripe, secret: string): WebhookParser {
  return (rawBody, signature) => {
    const event = stripe.webhooks.constructEvent(rawBody, signature, secret);
    return toPaymentEvent(event);
  };
}

export function toPaymentEvent(event: Stripe.Event): PaymentEvent | null {
  if (!event.type.startsWith("checkout.session.")) return null;
  const s = event.data.object as Stripe.Checkout.Session;
  const base = {
    id: event.id,
    sessionId: s.id,
    paymentId: idOf(s.payment_intent),
    invoiceId: idOf(s.invoice),
    amountCents: s.amount_total ?? null,
  };
  switch (event.type) {
    case "checkout.session.completed":
      // Carte : payé tout de suite. Virement SEPA : « unpaid » jusqu'à async_payment_succeeded.
      return { ...base, type: s.payment_status === "unpaid" ? "processing" : "paid" };
    case "checkout.session.async_payment_succeeded":
      return { ...base, type: "paid" };
    case "checkout.session.async_payment_failed":
      return { ...base, type: "failed" };
    case "checkout.session.expired":
      return { ...base, type: "expired" };
    default:
      return null;
  }
}
