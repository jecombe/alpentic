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
  // Prix de chaque option, même ordre, en centimes : 0 = comprise ou chiffrée dans le devis
  optionsPriceCents: number[];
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
  // Hébergement après la mise en ligne, par an : 0 = aucun, sinon au moins MIN_HOSTING_YEARLY_CENTS
  hostingYearlyCents: number;
  active: boolean;
  position: number;
};

export type OfferInput = Omit<Offer, "id">;

// 100 € par an : le plancher annoncé sur le site et dans les CGV
export const MIN_HOSTING_YEARLY_CENTS = 10000;

export const offerName = (o: Pick<Offer, "nameFr" | "nameEn">, l: Locale) => (l === "en" ? o.nameEn : o.nameFr);

const lines = (a: string[]) => a.map((s) => s.trim()).filter(Boolean).slice(0, 12);

// Les options vont par paires FR / EN, avec leur prix : une option sans traduction reprend le libellé français,
// une option sans prix vaut 0. Les lignes vides sont ignorées en gardant l'alignement libellé ↔ prix.
function options(fr: string[], en: string[], prices: number[]) {
  const kept = fr.map((label, i) => ({ label: label.trim(), i })).filter((x) => x.label).slice(0, 6);
  const enLines = lines(en);
  const optionsPriceCents = kept.map((x) => prices[x.i] ?? 0);
  if (optionsPriceCents.some((c) => !Number.isInteger(c) || c < 0)) throw new ShopError("invalid_price", "optionsPrice");
  return { optionsFr: kept.map((x) => x.label), optionsEn: kept.map((x, j) => enLines[j] || x.label), optionsPriceCents };
}

// Total des options cochées (indices hors de l'offre ignorés)
export const optionsTotal = (o: Pick<Offer, "optionsPriceCents">, picked: number[]) => picked.reduce((sum, i) => sum + (o.optionsPriceCents[i] ?? 0), 0);

export function validateOffer(o: OfferInput): OfferInput {
  const slug = o.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) throw new ShopError("invalid_slug", "slug");
  const nameFr = o.nameFr.trim();
  const nameEn = o.nameEn.trim() || nameFr;
  if (!nameFr) throw new ShopError("offer_name_required", "nameFr");
  if (!Number.isInteger(o.priceCents) || o.priceCents <= 0) throw new ShopError("invalid_price", "priceCents");
  const h = o.hostingYearlyCents;
  if (!Number.isInteger(h) || h < 0 || (h > 0 && h < MIN_HOSTING_YEARLY_CENTS)) throw new ShopError("invalid_price", "hostingYearlyCents");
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
    ...options(o.optionsFr, o.optionsEn, o.optionsPriceCents ?? []),
    launchPerkFr: o.launchPerkFr.trim(),
    launchPerkEn: o.launchPerkEn.trim() || o.launchPerkFr.trim(),
    position: Number.isInteger(o.position) ? o.position : 0,
  };
}
