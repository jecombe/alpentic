import { ShopError } from "./errors.ts";

// Échéancier d'un projet livré par étapes (automatisations, projets PME) :
//   acompte à la signature, puis une étape par lot livré, chacune payée quand elle est validée.
// Une étape passe de « à venir » à « livrée, à valider » (Jérémy), puis « payée » (le client paie).
// Les étapes se suivent : on ne livre la suivante qu'une fois la précédente payée.
export type MilestoneStatus = "pending" | "ready" | "paid";

export type Milestone = {
  id: string;
  orderId: string;
  position: number;
  label: string;
  // Part du prix total, en pourcentage. Acompte + étapes = 100 %.
  pct: number;
  status: MilestoneStatus;
  readyAt: Date | null;
  paidAt: Date | null;
};

export type MilestoneInput = { label: string; pct: number };

export const MAX_MILESTONES = 8;

// Une étape par ligne : « 30 | Lot 1 : demande sur le site → devis automatique »
export function parseMilestones(text: string): MilestoneInput[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(\d{1,3})\s*%?\s*[|;:]\s*(.+)$/.exec(line);
      if (!m) throw new ShopError("invalid_milestones", "milestones");
      return { pct: Number(m[1]), label: m[2]!.trim() };
    });
}

// Vide : pas d'échéancier (acompte puis solde, comme un site). Sinon, acompte + étapes = 100 %.
export function validateMilestones(list: MilestoneInput[], depositPct: number): MilestoneInput[] {
  if (list.length === 0) return [];
  if (list.length > MAX_MILESTONES) throw new ShopError("invalid_milestones", "milestones");
  const clean = list.map((m) => ({ label: m.label.trim().slice(0, 200), pct: m.pct }));
  if (clean.some((m) => m.label.length < 2 || !Number.isInteger(m.pct) || m.pct < 1)) throw new ShopError("invalid_milestones", "milestones");
  if (depositPct + clean.reduce((s, m) => s + m.pct, 0) !== 100) throw new ShopError("milestones_total", "milestones");
  return clean;
}

// Montant TTC de chaque étape. La dernière absorbe l'arrondi : acompte + étapes = total, au centime près.
export function milestoneAmounts(total: number, deposit: number, list: Pick<Milestone, "pct">[]): number[] {
  const out = list.map((m) => Math.round((total * m.pct) / 100));
  if (out.length) out[out.length - 1] = total - deposit - out.slice(0, -1).reduce((s, c) => s + c, 0);
  return out;
}

// Prochaine étape à livrer : la première pas encore payée, si aucune n'attend déjà sa validation
export function nextToDeliver(list: Milestone[]): Milestone | null {
  if (list.some((m) => m.status === "ready")) return null;
  return list.find((m) => m.status === "pending") ?? null;
}

export const allPaid = (list: Milestone[]) => list.length > 0 && list.every((m) => m.status === "paid");
