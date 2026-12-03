// Libellés des statistiques de tâches, accordés au nombre
const WORDS: Record<string, [string, string]> = {
  found: ["trouvé", "trouvés"],
  triaged: ["trié", "triés"],
  kept: ["gardé au tri", "gardés au tri"],
  dropped: ["écarté au tri", "écartés au tri"],
  added: ["nouveau", "nouveaux"],
  studied: ["étudié", "étudiés"],
  drafts: ["brouillon", "brouillons"],
  discarded: ["écarté", "écartés"],
  failed: ["échec", "échecs"],
  fresh: ["nouvel avis", "nouveaux avis"],
  notified: ["signalé", "signalés"],
  toCall: ["à appeler", "à appeler"],
  followups: ["relance", "relances"],
  replies: ["réponse", "réponses"],
  alerts: ["alerte", "alertes"],
};

export function statsLine(stats: Record<string, unknown>, opts: { skipZero?: boolean } = {}) {
  if (stats.skipped) return "non configuré";
  const parts = Object.entries(WORDS)
    .map(([k, [one, many]]) => [stats[k], one, many] as const)
    .filter(([v]) => typeof v === "number" && (!opts.skipZero || v > 0))
    .map(([v, one, many]) => `${v} ${(v as number) > 1 ? many : one}`);
  return parts.join(", ") || "rien de nouveau";
}
