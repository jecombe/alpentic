// Devis faits par un commercial : ses limites, sans base ni interface (testées seules).
import { ShopError } from "./errors.ts";

// Un commercial autorisé (droit « devis » donné dans le tableau de bord de prospection)
export type Quoter = { name: string };

// Il ne descend pas sous le prix de départ de l'offre, et l'acompte est celui des réglages :
// seul Jérémy accorde une remise ou change l'acompte.
export function assertSellerPrice(priceCents: number, offerPriceCents: number) {
  if (!Number.isInteger(priceCents) || priceCents <= 0) throw new ShopError("invalid_price", "price");
  if (priceCents < offerPriceCents) throw new ShopError("price_below_offer", "price");
}
