import type { PaymentKind } from "./order.ts";

export type PaymentStatus = "pending" | "processing" | "paid" | "failed" | "expired" | "refunded";

export type Payment = {
  id: string;
  orderId: string;
  kind: PaymentKind;
  // Étape de l'échéancier payée par ce paiement (kind = "milestone")
  milestoneId: string | null;
  // TTC, en centimes
  amountCents: number;
  status: PaymentStatus;
  providerSessionId: string | null;
  providerPaymentId: string | null;
  providerInvoiceId: string | null;
  paidAt: Date | null;
  createdAt: Date;
};

// Événement de paiement normalisé, quel que soit le prestataire (Stripe aujourd'hui)
export type PaymentEvent = {
  id: string;
  type: "paid" | "processing" | "failed" | "expired";
  sessionId: string;
  paymentId: string | null;
  invoiceId: string | null;
  amountCents: number | null;
};
