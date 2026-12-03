import { amounts, statusAfterPayment, statusBeforePayment, type Order } from "../domain/order.ts";
import type { PaymentEvent } from "../domain/payment.ts";
import type { Deps, Mail } from "../ports/index.ts";
import { adminMail, completedMail, depositPaidMail } from "./notifications.ts";
import { adminOrderUrl } from "./orders.ts";

export type EventOutcome = "duplicate" | "unknown_session" | "ignored" | "recorded" | "advanced" | "needs_attention";

// Traite un événement du prestataire de paiement. Idempotent : un événement rejoué est ignoré,
// et tout se fait dans une transaction (si quelque chose échoue, le prestataire renverra l'événement).
export async function handlePaymentEvent(d: Deps, ev: PaymentEvent): Promise<EventOutcome> {
  const mails: Mail[] = [];
  const outcome = await d.tx(async (r): Promise<EventOutcome> => {
    if (!(await r.events.claim(ev.id))) return "duplicate";
    const payment = await r.payments.bySession(ev.sessionId);
    if (!payment) return "unknown_session";
    if (payment.status === "paid" || payment.status === "refunded") return "ignored";

    if (ev.type === "processing") {
      await r.payments.update(payment.id, { status: "processing", providerPaymentId: ev.paymentId });
      return "recorded";
    }
    if (ev.type === "failed" || ev.type === "expired") {
      await r.payments.update(payment.id, { status: ev.type });
      await r.audit.record({ actorId: null, orderId: payment.orderId, action: `payment.${ev.type}`, data: { kind: payment.kind } });
      return "recorded";
    }

    // Paiement encaissé
    const now = d.clock.now();
    await r.payments.update(payment.id, { status: "paid", paidAt: now, providerPaymentId: ev.paymentId, providerInvoiceId: ev.invoiceId });
    const order = await r.orders.withCustomer(payment.orderId);
    if (!order) return "needs_attention";

    const alert = (why: string) => {
      mails.push(adminMail(d.config.notifyEmail, `À vérifier : paiement ${order.number}`, [why, `Montant : ${(ev.amountCents ?? payment.amountCents) / 100} €`], adminOrderUrl(d, order.id)));
    };

    if (ev.amountCents !== null && ev.amountCents !== payment.amountCents) {
      await r.audit.record({ actorId: null, orderId: order.id, action: "payment.amount_mismatch", data: { expected: payment.amountCents, got: ev.amountCents } });
      alert(`Montant reçu (${ev.amountCents}) différent du montant attendu (${payment.amountCents}).`);
      return "needs_attention";
    }

    const next = statusAfterPayment(payment.kind);
    const updated = await r.orders.update(
      order.id,
      next === "completed" ? { status: next, completedAt: now } : { status: next },
      statusBeforePayment(payment.kind),
    );
    await r.audit.record({ actorId: null, orderId: order.id, action: `payment.paid`, data: { kind: payment.kind, cents: payment.amountCents } });

    if (!updated) {
      // Ex. commande annulée pendant que le client payait : remboursement à faire à la main
      await r.audit.record({ actorId: null, orderId: order.id, action: "payment.unexpected_state", data: { status: order.status } });
      alert(`Paiement reçu alors que la commande est « ${order.status} ». À rembourser ou à régulariser dans Stripe.`);
      return "needs_attention";
    }

    const c = order.customer;
    const link = `${d.config.baseUrl}${c.locale === "en" ? "/en" : ""}/compte/commandes/${order.id}`;
    if (payment.kind === "deposit") {
      await r.jobs.enqueue("instance.create", order.id, { host: order.previewHost });
      if (order.domainMode === "buy" && order.domain) await r.jobs.enqueue("domain.purchase", order.id, { domain: order.domain });
      mails.push(depositPaidMail(c.email, c.name, updated, link, c.locale));
    } else {
      await r.jobs.enqueue("instance.go_live", order.id, { host: order.previewHost, domain: order.domain });
      mails.push(completedMail(c.email, c.name, updated, link, c.locale));
    }
    const a = amounts(updated as Order);
    mails.push(
      adminMail(
        d.config.notifyEmail,
        `${payment.kind === "deposit" ? "Acompte" : "Solde"} reçu ${order.number}`,
        [`${c.name}${c.company ? ` (${c.company})` : ""}`, `${order.projectName} : ${payment.amountCents / 100} € encaissés${a ? ` sur ${a.total / 100} €` : ""}`],
        adminOrderUrl(d, order.id),
      ),
    );
    return "advanced";
  });

  // Les e-mails partent après la validation de la transaction, jamais pour un état annulé
  for (const m of mails) await d.mailer.send(m).catch((e) => console.error("Envoi e-mail", e));
  return outcome;
}
