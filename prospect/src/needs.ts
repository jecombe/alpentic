// Ce dont un prospect a besoin (site web, automatisation, ou les deux) et sa priorité.
// Le besoin vient de l'étude (l'IA le dit) ; pour les prospects étudiés avant, on le déduit de l'offre conseillée.

export const NEEDS = ["site", "automation"] as const;
export type Need = (typeof NEEDS)[number];

export const NEED: Record<Need, { emoji: string; label: string }> = {
  site: { emoji: "🌐", label: "Site web" },
  automation: { emoji: "⚙️", label: "Automatisation" },
};

// Filtre du tableau de bord
export const NEED_FILTERS = { site: "Site web", automation: "Automatisation", both: "Site + automatisation" } as const;
export type NeedFilter = keyof typeof NEED_FILTERS;

const SITE_OFFER = /^(page de lancement|site vitrine|site sur mesure)/i;
const AUTOMATION_OFFER = /^(automatisation|mise en place|assistant)/i;

export function needsFromOffer(offer: string | null | undefined): Need[] {
  if (!offer) return [];
  const out: Need[] = [];
  if (SITE_OFFER.test(offer.trim())) out.push("site");
  if (AUTOMATION_OFFER.test(offer.trim())) out.push("automation");
  return out;
}

// Toujours dans le même ordre, sans doublon ni valeur inconnue
export function normalizeNeeds(list: readonly string[]): Need[] {
  return NEEDS.filter((n) => list.includes(n));
}

// « 🌐 Site web », « ⚙️ Automatisation », « 🌐 Site + ⚙️ Automatisation »
export function needsLabel(needs: readonly string[]): string {
  const n = normalizeNeeds(needs);
  if (n.length === 2) return `${NEED.site.emoji} Site + ${NEED.automation.emoji} Automatisation`;
  if (n.length === 1) return `${NEED[n[0]!].emoji} ${NEED[n[0]!].label}`;
  return "";
}

export type Priority = { key: "hot" | "warm" | "cold"; emoji: string; label: string };

export function priority(score: number | null): Priority | null {
  if (score === null) return null;
  if (score >= 75) return { key: "hot", emoji: "🔥", label: "Prioritaire" };
  if (score >= 60) return { key: "warm", emoji: "👍", label: "Intéressant" };
  return { key: "cold", emoji: "💤", label: "À voir" };
}

// Ligne de badges pour Telegram : « 🔥 Prioritaire · 🌐 Site + ⚙️ Automatisation »
export function badgeLine(lead: { score: number | null; needs: readonly string[] }): string {
  const p = priority(lead.score);
  return [p ? `${p.emoji} ${p.label}` : "", needsLabel(lead.needs)].filter(Boolean).join(" · ");
}
