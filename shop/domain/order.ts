import { ShopError } from "./errors.ts";
import { split, type Split } from "./money.ts";
import { milestoneAmounts, validateMilestones, type Milestone, type MilestoneInput } from "./milestone.ts";

// Cycle de vie d'une commande :
//   quote_requested ─(prix fixé)→ pending_deposit ─(acompte payé)→ in_progress
//   in_progress ─(livré, aperçu en ligne)→ delivered ─(solde payé)→ completed
//   delivered ─(retouches demandées)→ in_progress
//   tout état non terminé → cancelled
export type OrderStatus = "quote_requested" | "pending_deposit" | "in_progress" | "delivered" | "completed" | "cancelled";
export type DomainMode = "own" | "buy" | "later";
// milestone : une étape d'un échéancier (projet livré par lots)
export type PaymentKind = "deposit" | "balance" | "milestone";
// Option choisie à la commande, copiée dans les deux langues
// priceCents absent sur les commandes passées avant les options payantes
export type OrderOption = { fr: string; en: string; priceCents?: number };

export type Order = {
  id: string;
  number: string;
  userId: string;
  offerId: string;
  offerNameFr: string;
  offerNameEn: string;
  status: OrderStatus;
  projectName: string;
  brief: string;
  domainMode: DomainMode;
  domain: string | null;
  options: OrderOption[];
  // Commande passée au prix de lancement (elle occupe une des places de l'offre)
  launch: boolean;
  // Hors taxes. Null tant qu'un devis n'est pas chiffré.
  priceCents: number | null;
  depositPct: number;
  vatRate: number;
  hostingYearlyCents: number;
  previewHost: string;
  previewUrl: string | null;
  // Null pour un devis créé par Jérémy : le client accepte les CGV au moment de payer l'acompte
  termsAcceptedAt: Date | null;
  withdrawalWaiverAt: Date | null;
  adminNote: string;
  deliveredAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export const TERMINAL: readonly OrderStatus[] = ["completed", "cancelled"];

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  quote_requested: ["pending_deposit", "cancelled"],
  pending_deposit: ["in_progress", "cancelled"],
  in_progress: ["delivered", "cancelled"],
  delivered: ["completed", "in_progress", "cancelled"],
  completed: [],
  cancelled: [],
};

export const canTransition = (from: OrderStatus, to: OrderStatus) => TRANSITIONS[from].includes(to);

export function assertTransition(from: OrderStatus, to: OrderStatus) {
  if (!canTransition(from, to)) throw new ShopError("invalid_transition");
}

// Devis préparé par Jérémy : le client doit accepter les CGV (et, s'il est particulier, choisir
// pour le délai de rétractation) avant le premier paiement
export const needsConsent = (o: Pick<Order, "termsAcceptedAt">) => o.termsAcceptedAt === null;
export type PaymentConsent = { acceptTerms: boolean; waiveWithdrawal: boolean };

// Devis préparé par Jérémy après un échange (appel découverte, rendez-vous) : prix déjà fixé
export type QuoteInput = {
  customerId: string;
  offerId: string;
  projectName: string;
  brief: string;
  priceCents: number;
  depositPct: number;
  // Échéancier facultatif : sans étapes, acompte puis solde à la livraison
  milestones?: MilestoneInput[];
};

export function validateQuote(q: QuoteInput) {
  const projectName = q.projectName.trim().slice(0, 120);
  if (projectName.length < 2) throw new ShopError("project_name_required", "projectName");
  const brief = q.brief.trim();
  if (brief.length > 5000) throw new ShopError("brief_too_long", "brief");
  if (!Number.isInteger(q.priceCents) || q.priceCents <= 0) throw new ShopError("invalid_price", "priceCents");
  if (!Number.isInteger(q.depositPct) || q.depositPct < 1 || q.depositPct > 100) throw new ShopError("invalid_deposit", "depositPct");
  const milestones = validateMilestones(q.milestones ?? [], q.depositPct);
  return { ...q, projectName, brief, milestones };
}

// Le client peut annuler tant qu'il n'a rien payé
export const clientCanCancel = (o: Pick<Order, "status">) => o.status === "quote_requested" || o.status === "pending_deposit";

export function amounts(o: Pick<Order, "priceCents" | "vatRate" | "depositPct">): Split | null {
  return o.priceCents ? split(o.priceCents, o.vatRate, o.depositPct) : null;
}

export type AmountDue = { kind: PaymentKind; cents: number; milestoneId?: string };

// Ce que le client doit payer maintenant, s'il doit quelque chose. Avec un échéancier, le solde
// est remplacé par les étapes : l'étape livrée et pas encore payée.
export function amountDue(o: Order, milestones: Milestone[] = []): AmountDue | null {
  const a = amounts(o);
  if (!a) return null;
  if (o.status === "pending_deposit") return { kind: "deposit", cents: a.deposit };
  if (milestones.length) {
    if (o.status !== "in_progress") return null;
    const i = milestones.findIndex((m) => m.status === "ready");
    if (i < 0) return null;
    return { kind: "milestone", cents: milestoneAmounts(a.total, a.deposit, milestones)[i]!, milestoneId: milestones[i]!.id };
  }
  if (o.status === "delivered" && a.balance > 0) return { kind: "balance", cents: a.balance };
  return null;
}

// Statut atteint une fois un paiement encaissé
export const statusAfterPayment = (kind: PaymentKind): OrderStatus => (kind === "deposit" ? "in_progress" : "completed");
export const statusBeforePayment = (kind: PaymentKind): OrderStatus => (kind === "deposit" ? "pending_deposit" : "delivered");

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeDomain(input: string | null | undefined): string | null {
  const d = (input ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  if (!d) return null;
  if (!DOMAIN_RE.test(d)) throw new ShopError("invalid_domain", "domain");
  return d;
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

// AL-2026-0042
export const orderNumber = (year: number, seq: number) => `AL-${year}-${String(seq).padStart(4, "0")}`;

// chalet-les-cimes-0042.apercu.alpentic.com : lisible pour le client, unique grâce au numéro
export function previewHostFor(projectName: string, seq: number, previewDomain: string): string {
  const base = slugify(projectName) || "site";
  return `${base}-${String(seq).padStart(4, "0")}.${previewDomain}`;
}

export type OrderRequest = {
  projectName: string;
  brief: string;
  domainMode: DomainMode;
  domain: string | null;
  acceptTerms: boolean;
  waiveWithdrawal: boolean;
  // Index des options cochées parmi celles de l'offre
  options?: number[];
};

export function validateOrderRequest(r: OrderRequest) {
  const projectName = r.projectName.trim().slice(0, 120);
  if (projectName.length < 2) throw new ShopError("project_name_required", "projectName");
  const brief = r.brief.trim();
  if (brief.length > 5000) throw new ShopError("brief_too_long", "brief");
  const domainMode: DomainMode = r.domainMode === "own" || r.domainMode === "buy" ? r.domainMode : "later";
  const domain = domainMode === "later" ? null : normalizeDomain(r.domain);
  if (domainMode !== "later" && !domain) throw new ShopError("invalid_domain", "domain");
  if (!r.acceptTerms) throw new ShopError("terms_required", "acceptTerms");
  const options = [...new Set((r.options ?? []).filter((i) => Number.isInteger(i) && i >= 0))];
  return { projectName, brief, domainMode, domain, waiveWithdrawal: !!r.waiveWithdrawal, options };
}

// Particulier sans renonciation expresse : les travaux ne commencent qu'après 14 jours
export const WITHDRAWAL_DAYS = 14;
export function workCanStartOn(o: Pick<Order, "createdAt" | "withdrawalWaiverAt">, customerKind: "pro" | "particulier"): Date {
  if (customerKind === "pro" || o.withdrawalWaiverAt) return o.createdAt;
  return new Date(o.createdAt.getTime() + WITHDRAWAL_DAYS * 864e5);
}

export function validatePreviewUrl(url: string): string {
  const u = url.trim();
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error();
    return parsed.toString();
  } catch {
    throw new ShopError("preview_url_required", "previewUrl");
  }
}
