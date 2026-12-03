// Montants en centimes. Les prix sont saisis hors taxes ; on encaisse le TTC.

export function withVat(htCents: number, vatRate: number): number {
  return Math.round(htCents * (1 + vatRate / 100));
}

export type Split = { total: number; deposit: number; balance: number };

// Acompte et solde TTC. Le solde absorbe l'arrondi : acompte + solde = total, au centime près.
export function split(htCents: number, vatRate: number, depositPct: number): Split {
  if (!Number.isInteger(htCents) || htCents <= 0) throw new RangeError("Prix invalide");
  if (!Number.isInteger(depositPct) || depositPct < 1 || depositPct > 100) throw new RangeError("Acompte invalide");
  const total = withVat(htCents, vatRate);
  const deposit = Math.round((total * depositPct) / 100);
  return { total, deposit, balance: total - deposit };
}

export function formatEur(cents: number, locale: "fr" | "en" = "fr"): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

// « 990 », « 990,50 », « 1 200 € » saisis dans l'admin → centimes
export function parseEur(input: string): number | null {
  const s = input.replace(/[\s €]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
