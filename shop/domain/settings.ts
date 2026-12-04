import { ShopError } from "./errors.ts";
import { DEFAULT_AGENDA, validateAgenda, type Agenda } from "./booking.ts";

export type Settings = {
  // Acompte par défaut, en % du total
  depositPct: number;
  // 0 = franchise en base de TVA (« TVA non applicable, art. 293 B du CGI »)
  vatRate: number;
  // Les aperçus sont servis sous <client>.<previewDomain>
  previewDomain: string;
  // Interrupteur général des commandes
  ordersOpen: boolean;
  // Offre de lancement : dernier jour inclus (AAAA-MM-JJ) et nombre de places ; null = sans limite
  launchEndsOn: string | null;
  launchSlots: number | null;
  // Disponibilités pour les rendez-vous (premier appel des automatisations)
  agenda: Agenda;
};

export const DEFAULT_SETTINGS: Settings = { depositPct: 30, vatRate: 0, previewDomain: "apercu.alpentic.com", ordersOpen: true, launchEndsOn: null, launchSlots: null, agenda: DEFAULT_AGENDA };

export function validateSettings(s: Settings): Settings {
  if (!Number.isInteger(s.depositPct) || s.depositPct < 1 || s.depositPct > 100) throw new ShopError("invalid_deposit", "depositPct");
  if (!Number.isFinite(s.vatRate) || s.vatRate < 0 || s.vatRate > 30) throw new ShopError("invalid_vat", "vatRate");
  const previewDomain = s.previewDomain.trim().toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(previewDomain)) throw new ShopError("invalid_preview_domain", "previewDomain");
  const launchEndsOn = s.launchEndsOn?.trim() || null;
  if (launchEndsOn !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(launchEndsOn) || Number.isNaN(Date.parse(launchEndsOn)))) throw new ShopError("invalid_launch", "launchEndsOn");
  if (s.launchSlots !== null && (!Number.isInteger(s.launchSlots) || s.launchSlots < 0 || s.launchSlots > 1000)) throw new ShopError("invalid_launch", "launchSlots");
  return { depositPct: s.depositPct, vatRate: Math.round(s.vatRate * 100) / 100, previewDomain, ordersOpen: !!s.ordersOpen, launchEndsOn, launchSlots: s.launchSlots, agenda: validateAgenda(s.agenda ?? DEFAULT_AGENDA) };
}
