// Règles du suivi commercial, sans base ni Telegram : testées seules (test/sales.test.ts).
import { SALES_STAGES, SELLER_RIGHTS, type LeadStatus, type SalesStage, type SellerRight } from "../db/schema.ts";

export { SALES_STAGES, SELLER_RIGHTS, type SalesStage, type SellerRight };

// Ce que l'admin peut autoriser, commercial par commercial. Le reste (voir et faire avancer
// ses prospects, noter, lâcher) est permis à tout commercial actif, sur ses prospects seulement.
export const RIGHT_INFO: Record<SellerRight, { label: string; detail: string }> = {
  prendre: { label: "Prendre des prospects", detail: "Se servir dans les prospects libres (bouton « Je prends »). Sans ce droit, il ne travaille que ceux que tu lui confies." },
  envoyer: { label: "Envoyer les e-mails", detail: "Valider, modifier ou ignorer les e-mails préparés pour ses prospects. Ils partent de ton adresse." },
  devis: { label: "Faire des devis", detail: "Créer sur le site des devis payables en ligne, pour ses clients, au prix de l'offre ou plus." },
  etude: { label: "Relancer une étude", detail: "Demander à l'agent de réétudier un de ses prospects (consomme l'abonnement Claude)." },
  opportunites: { label: "Voir les opportunités", detail: "Consulter les appels d'offres et missions repérés (lecture seule)." },
};
export const isRight = (r: unknown): r is SellerRight => typeof r === "string" && (SELLER_RIGHTS as readonly string[]).includes(r);

// Les mots du commercial, dans l'ordre du cycle de vente
export const STAGE: Record<SalesStage, { label: string; emoji: string; tone: string }> = {
  a_contacter: { label: "À contacter", emoji: "🆕", tone: "muted" },
  injoignable: { label: "Pas de réponse", emoji: "📵", tone: "muted" },
  a_rappeler: { label: "À rappeler", emoji: "⏰", tone: "amber" },
  en_discussion: { label: "En discussion", emoji: "💬", tone: "blue" },
  rdv: { label: "RDV fixé", emoji: "📅", tone: "blue" },
  devis: { label: "Devis envoyé", emoji: "📄", tone: "amber" },
  gagne: { label: "Signé", emoji: "🎉", tone: "green" },
  perdu: { label: "Perdu", emoji: "❌", tone: "muted" },
};

export const stageLabel = (s: SalesStage | null | undefined) => (s ? `${STAGE[s].emoji} ${STAGE[s].label}` : "—");
export const isStage = (s: unknown): s is SalesStage => typeof s === "string" && (SALES_STAGES as readonly string[]).includes(s);

// Étapes qui méritent de prévenir l'équipe dans le groupe
export const MILESTONES: ReadonlySet<SalesStage> = new Set(["rdv", "devis", "gagne"]);
// Étapes où le prospect n'est plus « en cours » dans le portefeuille
export const CLOSED: ReadonlySet<SalesStage> = new Set(["gagne", "perdu"]);

// Un prospect se prend s'il a été jugé intéressant et n'est ni clos ni écarté
export const TAKEABLE: readonly LeadStatus[] = ["qualified", "draft_ready", "contacted", "replied"];

export function takeRefusal(lead: { status: LeadStatus; assigned_to: number | null }, sellerId: number): string | null {
  if (lead.assigned_to === sellerId) return "Tu l'as déjà.";
  if (lead.assigned_to !== null) return "Déjà pris par quelqu'un d'autre.";
  if (!TAKEABLE.includes(lead.status)) return "Ce prospect n'est pas disponible.";
  return null;
}

// Le statut technique du prospect suit l'étape commerciale, pour que l'entonnoir et les
// tâches automatiques (relances, résumé) restent justes. Il n'avance jamais à reculons.
export function statusForStage(current: LeadStatus, stage: SalesStage): LeadStatus {
  if (current === "do_not_contact") return current;
  switch (stage) {
    case "gagne":
      return "won";
    case "perdu":
      return "lost";
    case "en_discussion":
    case "rdv":
    case "devis":
      return "replied";
    case "injoignable":
    case "a_rappeler":
      return ["new", "qualified", "draft_ready"].includes(current) ? "contacted" : current;
    case "a_contacter":
      return current;
  }
}

// Qui agit : l'admin (Jérémy) ou un commercial
export type Actor = { kind: "admin" } | { kind: "seller"; id: number; name: string; rights: readonly SellerRight[] };

export const may = (actor: Actor, right: SellerRight) => actor.kind === "admin" || actor.rights.includes(right);

// Changer l'étape, noter, lâcher : le commercial à qui le prospect est attribué, ou l'admin
export const canWork = (actor: Actor, lead: { assigned_to: number | null }) =>
  actor.kind === "admin" || lead.assigned_to === actor.id;

// Voir la fiche : l'admin, le commercial attribué, ou n'importe quel commercial si le prospect est libre et disponible
export const canView = (actor: Actor, lead: { assigned_to: number | null; status: LeadStatus }) =>
  canWork(actor, lead) || (lead.assigned_to === null && TAKEABLE.includes(lead.status));

export const actorName = (a: Actor) => (a.kind === "admin" ? "Jérémy" : a.name);
