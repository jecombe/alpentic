import { ShopError } from "./errors.ts";
import type { Locale } from "./user.ts";

// Site web : commandé et payé en ligne. Automatisation : on commence par un rendez-vous.
export type OfferCategory = "web" | "automation";

export type Offer = {
  id: string;
  slug: string;
  category: OfferCategory;
  nameFr: string;
  nameEn: string;
  pitchFr: string;
  pitchEn: string;
  includesFr: string[];
  includesEn: string[];
  // Options proposées à la commande (ex. « Automatisation IA »), même ordre dans les deux langues
  optionsFr: string[];
  optionsEn: string[];
  // Hors taxes, en centimes. Sur devis : prix « à partir de ».
  priceCents: number;
  // Prix pendant l'offre de lancement (null : pas de prix de lancement pour cette offre)
  launchPriceCents: number | null;
  // Ce que l'offre de lancement ajoute (ex. « fiche Google Business incluse »), affiché pendant l'offre
  launchPerkFr: string;
  launchPerkEn: string;
  quoteOnly: boolean;
  // Acompte propre à l'offre ; null = réglage général
  depositPct: number | null;
  hostingMonthlyCents: number;
  active: boolean;
  position: number;
};

export type OfferInput = Omit<Offer, "id">;

export const offerName = (o: Pick<Offer, "nameFr" | "nameEn">, l: Locale) => (l === "en" ? o.nameEn : o.nameFr);

const lines = (a: string[]) => a.map((s) => s.trim()).filter(Boolean).slice(0, 12);

// Les options vont par paires FR / EN : une option sans traduction reprend le libellé français
function options(fr: string[], en: string[]) {
  const optionsFr = lines(fr).slice(0, 6);
  const enLines = lines(en);
  return { optionsFr, optionsEn: optionsFr.map((label, i) => enLines[i] || label) };
}

export function validateOffer(o: OfferInput): OfferInput {
  const slug = o.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) throw new ShopError("invalid_slug", "slug");
  const nameFr = o.nameFr.trim();
  const nameEn = o.nameEn.trim() || nameFr;
  if (!nameFr) throw new ShopError("offer_name_required", "nameFr");
  if (!Number.isInteger(o.priceCents) || o.priceCents <= 0) throw new ShopError("invalid_price", "priceCents");
  if (!Number.isInteger(o.hostingMonthlyCents) || o.hostingMonthlyCents < 0) throw new ShopError("invalid_price", "hostingMonthlyCents");
  if (o.launchPriceCents !== null && (!Number.isInteger(o.launchPriceCents) || o.launchPriceCents <= 0 || o.launchPriceCents >= o.priceCents)) {
    throw new ShopError("invalid_launch", "launchPrice");
  }
  if (o.depositPct !== null && (!Number.isInteger(o.depositPct) || o.depositPct < 1 || o.depositPct > 100)) {
    throw new ShopError("invalid_deposit", "depositPct");
  }
  return {
    ...o,
    category: o.category === "automation" ? "automation" : "web",
    slug,
    nameFr,
    nameEn,
    pitchFr: o.pitchFr.trim(),
    pitchEn: o.pitchEn.trim(),
    includesFr: lines(o.includesFr),
    includesEn: lines(o.includesEn),
    ...options(o.optionsFr, o.optionsEn),
    launchPerkFr: o.launchPerkFr.trim(),
    launchPerkEn: o.launchPerkEn.trim() || o.launchPerkFr.trim(),
    position: Number.isInteger(o.position) ? o.position : 0,
  };
}
