// Devis faits par un commercial, depuis son compte sur le site (/compte/devis).
// Le droit vient du tableau de bord de prospection : compte vérifié, même adresse qu'un commercial
// actif qui a le droit « devis ». Ses limites :
// - le client doit déjà avoir un compte (il le trouve par son adresse, il ne parcourt pas la liste des clients) ;
// - pas sous le prix de départ de l'offre, et l'acompte est celui des réglages ;
// - il ne voit que ses propres devis. Jérémy est prévenu par e-mail de chacun.
import { ShopError } from "../domain/errors.ts";
import { formatEur } from "../domain/money.ts";
import { validateQuote, type Order } from "../domain/order.ts";
import { assertSellerPrice, type Quoter } from "../domain/sales.ts";
import { isAdmin, type User } from "../domain/user.ts";
import type { Deps, OrderWithCustomer } from "../ports/index.ts";
import { placeQuote } from "./admin.ts";
import { adminMail } from "./notifications.ts";

export type SellerQuoteInput = { customerEmail: string; offerId: string; projectName: string; brief: string; priceCents: number; prospectId?: number };

// Le commercial derrière ce compte, s'il peut faire des devis (null sinon)
export async function quoterOf(d: Deps, me: User | null): Promise<Quoter | null> {
  if (!me || me.emailVerifiedAt === null || isAdmin(me)) return null;
  return d.sales.quoterByEmail(me.email);
}

async function requireQuoter(d: Deps, me: User | null): Promise<{ user: User; quoter: Quoter }> {
  if (!me) throw new ShopError("unauthenticated");
  const quoter = await quoterOf(d, me);
  if (!quoter) throw new ShopError("forbidden");
  return { user: me, quoter };
}

// Les offres qu'il peut proposer : seulement les actives
export async function quotableOffers(d: Deps, me: User | null) {
  await requireQuoter(d, me);
  return d.repos.offers.list({ activeOnly: true });
}

export async function createSellerQuote(d: Deps, me: User | null, input: SellerQuoteInput): Promise<Order> {
  const { user, quoter } = await requireQuoter(d, me);
  const offer = await d.repos.offers.byId(input.offerId);
  if (!offer || !offer.active) throw new ShopError("offer_unavailable", "offerId");
  assertSellerPrice(input.priceCents, offer.priceCents);
  const customer = await d.repos.users.byEmail(input.customerEmail.trim().toLowerCase());
  // Pas de devis pour un admin, ni pour lui-même
  if (!customer || customer.role === "admin" || customer.id === user.id) throw new ShopError("customer_not_found", "customerEmail");
  const settings = await d.repos.settings.get();
  const q = validateQuote({ customerId: customer.id, offerId: offer.id, projectName: input.projectName, brief: input.brief, priceCents: input.priceCents, depositPct: settings.depositPct });
  const prospectId = Number.isInteger(input.prospectId) && input.prospectId! > 0 ? input.prospectId : undefined;
  const order = await placeQuote(d, user.id, customer, offer, q, { seller: quoter.name, ...(prospectId ? { prospectId } : {}) });
  await d.mailer.send(
    adminMail(
      d.config.notifyEmail,
      `Devis ${order.number} créé par ${quoter.name}`,
      [
        `${quoter.name} a créé un devis pour ${customer.name}${customer.company ? ` (${customer.company})` : ""}, ${customer.email}.`,
        `${offer.nameFr} · ${q.projectName}`,
        `Prix : ${formatEur(q.priceCents, "fr")}, acompte ${q.depositPct} %.`,
      ],
      `${d.config.baseUrl}/admin/commandes/${order.id}`,
    ),
  );
  return order;
}

// Ses devis, du plus récent au plus ancien, avec leur avancement
export async function sellerQuotes(d: Deps, me: User | null): Promise<OrderWithCustomer[]> {
  const { user } = await requireQuoter(d, me);
  const ids = await d.repos.audit.orderIdsBy(user.id, "order.quoted");
  const orders = await Promise.all(ids.map((id) => d.repos.orders.withCustomer(id)));
  return orders.filter((o): o is OrderWithCustomer => o !== null).sort((a, b) => +b.createdAt - +a.createdAt);
}
