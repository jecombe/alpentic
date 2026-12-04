// Qui a le droit de faire quoi sur le bot. Tout le monde dans la conversation (ton groupe) voit
// les messages ; agir demande un droit. L'admin (toi) a tous les droits. Les autres n'en ont
// aucun, sauf ceux donnés dans TELEGRAM_USERS, par exemple « 123456789:stats+drafts ».

export const RIGHTS = {
  stats: "/stats : voir les chiffres",
  run: "/chercher, /etudier, /resume : lancer les tâches",
  drafts: "valider, modifier ou ignorer les brouillons (et donc envoyer des e-mails)",
  opportunities: "trier les opportunités (intéressant, pas pour moi)",
  admin: "tout : /pause, /reprendre, discussion libre avec l'agent",
} as const;

export type Right = keyof typeof RIGHTS;
const isRight = (r: string): r is Right => Object.hasOwn(RIGHTS, r);

// « 123:stats+run, 456:drafts » → { 123 → {stats, run}, 456 → {drafts} }
export function parseUsers(spec: string): Map<number, Set<Right>> {
  const users = new Map<number, Set<Right>>();
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [idText, rightsText = ""] = part.split(":");
    const id = Number(idText);
    if (!Number.isInteger(id)) throw new Error(`TELEGRAM_USERS : identifiant invalide « ${idText} »`);
    const rights = rightsText.split("+").map((r) => r.trim()).filter(Boolean);
    const unknown = rights.filter((r) => !isRight(r));
    if (unknown.length) throw new Error(`TELEGRAM_USERS : droit inconnu « ${unknown.join(", ")} » (possibles : ${Object.keys(RIGHTS).join(", ")})`);
    users.set(id, new Set(rights as Right[]));
  }
  return users;
}

export function makeAccess(adminId: number, spec: string) {
  const users = parseUsers(spec);
  return {
    adminId,
    can(userId: number | undefined, right: Right): boolean {
      if (userId === undefined) return false;
      if (userId === adminId) return true;
      const rights = users.get(userId);
      return Boolean(rights && (rights.has("admin") || rights.has(right)));
    },
  };
}
