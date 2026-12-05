// Chiffrage des automatisations : une bibliothèque de briques validée par Jérémy, et un calcul
// déterministe. L'IA (plus tard) ne fait que choisir des briques : le prix vient toujours d'ici,
// pour que le même besoin donne le même prix, quel que soit l'employé.
//
// Deux sorties à partir du même chiffrage :
// - l'aperçu montré au client pendant l'appel : schéma, fourchette, frais mensuels, maintenance ;
// - le devis : prix exact (dans la fourchette) et échéancier par lots.
import { ShopError } from "./errors.ts";
import type { MilestoneInput } from "./milestone.ts";

// ── Règles de prix ────────────────────────────────────────────
export const PRICING = {
  hourlyCents: 9000, // 90 €/h
  // Un workflow « principal » ne se vend pas sous ce prix (la grille publique : à partir de 490 €)
  minPerWorkflowCents: 49000,
  // Un workflow de moins de 3 h est un complément d'un autre : il ne compte pas pour le plancher
  complementMaxHours: 3,
  // Temps fixe d'un projet : cadrage, puis tests, documentation et prise en main
  setupHours: 2,
  testsBaseHours: 2,
  testsPerWorkflowHours: 0.5,
  // Offre de lancement sur les automatisations
  launchDiscountPct: 30,
  // Maintenance conseillée
  maintenanceSmallCents: 4900, // 1 ou 2 workflows, sans IA
  maintenanceLargeCents: 7900, // 3 workflows et plus, ou réponses par IA
} as const;

// ── Outils (sur les comptes du client, payés par lui) ─────────
export type Tool = { id: string; name: string; monthly: [number, number]; note?: string };

export const TOOLS: Record<string, Tool> = {
  make: { id: "make", name: "Make", monthly: [10, 20], note: "fait tourner les workflows" },
  ical: { id: "ical", name: "Calendriers Airbnb / Booking (iCal)", monthly: [0, 0], note: "ou son channel manager" },
  tally: { id: "tally", name: "Tally", monthly: [0, 0], note: "formulaires" },
  google: { id: "google", name: "Google Sheets et Agenda", monthly: [0, 0] },
  email: { id: "email", name: "Sa messagerie (Gmail, Outlook)", monthly: [0, 0] },
  sms: { id: "sms", name: "Brevo (SMS)", monthly: [2, 10], note: "quelques centimes par SMS" },
  ai: { id: "ai", name: "API d'IA (OpenAI ou Claude)", monthly: [2, 10] },
  stripe: { id: "stripe", name: "Stripe", monthly: [0, 0], note: "≈ 1,5 % + 0,25 € par paiement" },
  agenda: { id: "agenda", name: "Prise de rendez-vous (Google Agenda, Calendly)", monthly: [0, 12] },
  invoicing: { id: "invoicing", name: "Son logiciel de facturation", monthly: [0, 0], note: "celui qu'il paie déjà" },
};

// ── Briques ───────────────────────────────────────────────────
// workflow : un déclencheur et la chaîne d'actions qui suit. extra : s'ajoute au projet.
export type BrickKind = "workflow" | "extra";

export type Brick = {
  id: string;
  kind: BrickKind;
  // Pour l'équipe
  label: string;
  // Pour le client : ce que ça fait pour lui, en une phrase
  clientLabel: string;
  trigger?: string;
  steps?: string[];
  hours: [number, number];
  tools: string[];
  // Réponses rédigées par une IA : maintenance plus suivie
  usesAi?: boolean;
};

export const BRICKS: Brick[] = [
  // Hébergement, conciergerie, location
  {
    id: "arrival-message",
    kind: "workflow",
    label: "Message avant l'arrivée",
    clientLabel: "Chaque voyageur reçoit ses infos d'arrivée (accès, codes, horaires) quelques jours avant, sans que vous ayez à y penser.",
    trigger: "Une réservation arrive",
    steps: ["Lecture des réservations", "Message à J-3 avec les infos du logement", "Lien vers vos services"],
    hours: [3, 4],
    tools: ["ical", "make", "email"],
  },
  {
    id: "order-form",
    kind: "workflow",
    label: "Commande de services en ligne",
    clientLabel: "Vos clients commandent eux-mêmes (linge, courses, petit-déjeuner…) ; la commande arrive rangée dans votre planning.",
    trigger: "Le client remplit le formulaire",
    steps: ["Formulaire de commande", "Confirmation automatique", "Ligne ajoutée au planning"],
    hours: [3, 4],
    tools: ["tally", "make", "google", "email"],
  },
  {
    id: "guest-questions",
    kind: "workflow",
    label: "Réponses automatiques aux questions",
    clientLabel: "Les questions qui reviennent (Wi-Fi, parking, horaires) reçoivent une réponse immédiate ; les autres vous sont transférées.",
    trigger: "Un client pose une question",
    steps: ["Réponse à partir de vos informations", "Transfert à vous si la réponse n'y est pas", "Récapitulatif des questions"],
    hours: [5, 6],
    tools: ["make", "ai", "email"],
    usesAi: true,
  },
  {
    id: "cleaning-dispatch",
    kind: "workflow",
    label: "Ménage prévenu à chaque départ",
    clientLabel: "La personne du ménage est prévenue automatiquement à chaque départ, avec le logement et l'heure.",
    trigger: "Date de départ",
    steps: ["Lecture des départs", "SMS à la personne du ménage", "Rappel la veille"],
    hours: [2, 3],
    tools: ["ical", "make", "sms"],
  },
  {
    id: "review-request",
    kind: "workflow",
    label: "Demande d'avis Google",
    clientLabel: "Après chaque séjour ou prestation, votre client reçoit un message pour laisser un avis Google.",
    trigger: "Fin du séjour ou de la prestation",
    steps: ["Message de remerciement à J+1", "Lien direct vers votre fiche Google"],
    hours: [1.5, 2.5],
    tools: ["make", "email"],
  },
  // Artisans, services, PME
  {
    id: "quote-from-request",
    kind: "workflow",
    label: "Demande sur le site → devis",
    clientLabel: "Une demande sur votre site devient un devis prêt à envoyer, avec vos prix, sans ressaisie.",
    trigger: "Une demande arrive sur le site",
    steps: ["Formulaire détaillé", "Devis généré à partir de vos tarifs", "Envoi au client ou à vous pour validation"],
    hours: [4, 6],
    tools: ["tally", "make", "google", "email"],
  },
  {
    id: "quote-followup",
    kind: "workflow",
    label: "Relance des devis sans réponse",
    clientLabel: "Les devis restés sans réponse sont relancés poliment, au bon moment.",
    trigger: "Un devis sans réponse depuis quelques jours",
    steps: ["Suivi des devis envoyés", "Relance à J+5 puis J+12", "Alerte si le client répond"],
    hours: [2, 3],
    tools: ["make", "google", "email"],
  },
  {
    id: "invoice-on-accept",
    kind: "workflow",
    label: "Facture à l'acceptation, relance des impayés",
    clientLabel: "Dès qu'un devis est accepté, la facture part ; les impayés sont relancés automatiquement.",
    trigger: "Un devis est accepté",
    steps: ["Facture créée dans votre logiciel", "Envoi au client", "Relance des impayés"],
    hours: [3, 5],
    tools: ["make", "invoicing", "email"],
  },
  {
    id: "booking-reminders",
    kind: "workflow",
    label: "Rendez-vous en ligne et rappels",
    clientLabel: "Vos clients prennent rendez-vous en ligne et reçoivent un rappel la veille : moins d'oublis.",
    trigger: "Un rendez-vous est pris",
    steps: ["Prise de rendez-vous en ligne", "Confirmation", "Rappel la veille par SMS"],
    hours: [2, 4],
    tools: ["agenda", "make", "sms"],
  },
  {
    id: "lead-intake",
    kind: "workflow",
    label: "Demandes rangées et alerte",
    clientLabel: "Chaque nouvelle demande (site, e-mail) est rangée dans un tableau de suivi, et vous êtes prévenu tout de suite.",
    trigger: "Une nouvelle demande arrive",
    steps: ["Demande rangée dans votre tableau", "Alerte sur votre téléphone", "Accusé de réception au client"],
    hours: [2, 3],
    tools: ["make", "google", "email"],
  },
  // Compléments
  {
    id: "online-payment",
    kind: "extra",
    label: "Paiement en ligne",
    clientLabel: "Paiement en ligne au moment de la commande.",
    hours: [1.5, 2],
    tools: ["stripe"],
  },
  {
    id: "english",
    kind: "extra",
    label: "Messages en anglais",
    clientLabel: "Tous les messages existent aussi en anglais, envoyés selon la langue du client.",
    hours: [1, 1.5],
    tools: [],
  },
  {
    id: "business-software",
    kind: "extra",
    label: "Connexion à un logiciel métier",
    clientLabel: "Connexion à votre logiciel métier, pour que les informations y arrivent toutes seules.",
    hours: [2, 4],
    tools: [],
  },
];

const byId = new Map(BRICKS.map((b) => [b.id, b]));

// ── Calcul ────────────────────────────────────────────────────
export type EstimateOptions = { launch?: boolean };

export type Estimate = {
  workflows: (Brick & { complement: boolean })[];
  extras: Brick[];
  hours: { min: number; max: number };
  // Fourchette de l'aperçu, en centimes, arrondie à 50 €
  range: { low: number; high: number };
  // Prix proposé pour le devis : milieu de la fourchette, arrondi à 10 €
  priceCents: number;
  // Plancher appliqué : nombre de workflows principaux × 490 €
  floorCents: number;
  launch: boolean;
  tools: Tool[];
  monthlyTools: { min: number; max: number };
  maintenanceCents: number;
  // Échéancier proposé, au format du devis
  depositPct: number;
  milestones: MilestoneInput[];
};

// « Demande d'avis Google » → « demande d'avis Google » : seule la première lettre passe en minuscule
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const roundDown = (cents: number, step: number) => Math.floor(cents / step) * step;
const roundUp = (cents: number, step: number) => Math.ceil(cents / step) * step;

export function estimate(brickIds: string[], opts: EstimateOptions = {}): Estimate {
  const ids = [...new Set(brickIds)];
  const bricks = ids.map((id) => {
    const b = byId.get(id);
    if (!b) throw new ShopError("unknown_brick");
    return b;
  });
  const workflows = bricks.filter((b) => b.kind === "workflow").map((b) => ({ ...b, complement: b.hours[1] <= PRICING.complementMaxHours }));
  const extras = bricks.filter((b) => b.kind === "extra");
  if (!workflows.length) throw new ShopError("no_workflow");

  const fixed = PRICING.setupHours + PRICING.testsBaseHours + PRICING.testsPerWorkflowHours * workflows.length;
  const min = fixed + bricks.reduce((s, b) => s + b.hours[0], 0);
  const max = fixed + bricks.reduce((s, b) => s + b.hours[1], 0);

  // Au moins un workflow compte pour le plancher, même petit
  const principal = Math.max(1, workflows.filter((w) => !w.complement).length);
  const floorCents = principal * PRICING.minPerWorkflowCents;
  const factor = opts.launch ? (100 - PRICING.launchDiscountPct) / 100 : 1;
  // Le plancher s'applique après l'arrondi : 490 € ne devient jamais 450 €
  const floorNow = Math.round(floorCents * factor);
  const low = Math.max(floorNow, roundDown(min * PRICING.hourlyCents * factor, 5000));
  const high = Math.max(low, roundUp(max * PRICING.hourlyCents * factor, 5000));
  const priceCents = Math.round((low + high) / 2 / 1000) * 1000;

  const tools = [...new Set(bricks.flatMap((b) => b.tools))].map((id) => TOOLS[id]!).filter(Boolean);
  const monthlyTools = { min: tools.reduce((s, t) => s + t.monthly[0], 0), max: tools.reduce((s, t) => s + t.monthly[1], 0) };
  const big = workflows.length >= 3 || bricks.some((b) => b.usesAi);

  return {
    workflows,
    extras,
    hours: { min, max },
    range: { low, high },
    priceCents,
    floorCents,
    launch: !!opts.launch,
    tools,
    monthlyTools,
    maintenanceCents: big ? PRICING.maintenanceLargeCents : PRICING.maintenanceSmallCents,
    ...schedule(workflows),
  };
}

// Un seul workflow : moitié à la signature, moitié à la mise en service.
// Plusieurs : 30 % d'acompte, des lots de deux workflows au prorata de leur temps, 10 % de recette.
export function schedule(workflows: Brick[]): { depositPct: number; milestones: MilestoneInput[] } {
  if (workflows.length <= 1) {
    const name = workflows[0]?.label ?? "Automatisation";
    return { depositPct: 50, milestones: [{ pct: 50, label: `Mise en service : ${lowerFirst(name)}, testé en réel` }] };
  }
  const lots: Brick[][] = [];
  for (let i = 0; i < workflows.length; i += 2) lots.push(workflows.slice(i, i + 2));
  const weight = (lot: Brick[]) => lot.reduce((s, b) => s + (b.hours[0] + b.hours[1]) / 2, 0);
  const total = lots.reduce((s, l) => s + weight(l), 0);
  const share = 60; // entre l'acompte (30) et la recette (10)
  const pcts = lots.map((l) => Math.max(1, Math.round((weight(l) / total) * share)));
  pcts[pcts.length - 1] = share - pcts.slice(0, -1).reduce((s, p) => s + p, 0);
  return {
    depositPct: 30,
    milestones: [
      ...lots.map((l, i) => ({ pct: pcts[i]!, label: `Lot ${i + 1} : ${l.map((b) => lowerFirst(b.label)).join(" + ")}` })),
      { pct: 10, label: "Recette : 2 semaines en réel, documentation remise" },
    ],
  };
}
