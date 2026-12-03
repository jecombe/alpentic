import { ShopError } from "./errors.ts";

export type Settings = {
  // Acompte par défaut, en % du total
  depositPct: number;
  // 0 = franchise en base de TVA (« TVA non applicable, art. 293 B du CGI »)
  vatRate: number;
  // Les aperçus sont servis sous <client>.<previewDomain>
  previewDomain: string;
  // Interrupteur général des commandes
  ordersOpen: boolean;
};

export const DEFAULT_SETTINGS: Settings = { depositPct: 30, vatRate: 0, previewDomain: "apercu.alpentic.com", ordersOpen: true };

export function validateSettings(s: Settings): Settings {
  if (!Number.isInteger(s.depositPct) || s.depositPct < 1 || s.depositPct > 100) throw new ShopError("invalid_deposit", "depositPct");
  if (!Number.isFinite(s.vatRate) || s.vatRate < 0 || s.vatRate > 30) throw new ShopError("invalid_vat", "vatRate");
  const previewDomain = s.previewDomain.trim().toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(previewDomain)) throw new ShopError("invalid_preview_domain", "previewDomain");
  return { depositPct: s.depositPct, vatRate: Math.round(s.vatRate * 100) / 100, previewDomain, ordersOpen: !!s.ordersOpen };
}
