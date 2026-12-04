// Parcours du diagnostic IA : questions guidées, puis l'IA propose une solution sur mesure.
// Partagé entre le composant de chat et la route API.

export type Profile = {
  secteur: string;
  tensions: string[];
  taille: string;
  outils: string;
  precision: string;
};

export type Question = {
  key: keyof Profile;
  ask: string;
  choices: string[];
  multi?: boolean;
  // Champ libre : placeholder affiché dans la zone de saisie
  free?: string;
  // Réponse « Autre » ou « Passer » qui bascule sur la saisie libre / passe la question
  skip?: string;
};

export const questions: Question[] = [
  {
    key: "secteur",
    ask: "Bonjour, je suis Dr Trace. Installez-vous : en deux minutes, on fait le bilan de santé de votre entreprise, et je vous dis où un site ou une automatisation vous ferait gagner du temps. Pour ouvrir le dossier : quel est votre secteur d'activité ?",
    choices: ["Hébergement & conciergerie", "Restaurant & bar", "Commerce & location", "Artisan & BTP", "Immobilier", "Santé & services"],
    free: "Ou décrivez votre activité…",
  },
  {
    key: "tensions",
    ask: "C'est noté. Maintenant, dites-moi où ça fait mal en ce moment. Choisissez tout ce qui vous parle.",
    choices: [
      "Trop de messages et d'appels répétitifs",
      "Réservations et planning",
      "Devis, factures et relances",
      "Avis Google et réputation",
      "Site web absent ou daté",
      "Clients étrangers, traductions",
    ],
    multi: true,
    free: "Autre chose ? Écrivez-le ici…",
  },
  {
    key: "taille",
    ask: "Vous êtes combien dans l'équipe ? (je prends la tension de l'organisation)",
    choices: ["Seul·e", "2 à 5", "6 à 20", "Plus de 20"],
  },
  {
    key: "outils",
    ask: "Quel est votre traitement actuel ? Je veux dire : quels logiciels utilisez-vous au quotidien (réservation, caisse, devis, agenda, messagerie…) ?",
    choices: [],
    free: "Ex. Lodgify, Zenchef, Obat, Google Agenda…",
    skip: "Aucun / je ne sais pas",
  },
  {
    key: "precision",
    ask: "Dernière question avant l'ordonnance : en une phrase, qu'est-ce qui vous prend le plus de temps dans une semaine type ?",
    choices: [],
    free: "Ex. je réponds aux mêmes questions de clients le soir…",
    skip: "Passer",
  },
];

const questionsEn: Question[] = [
  {
    key: "secteur",
    ask: "Hello, I'm Dr Trace. Take a seat: in two minutes we'll give your business a check-up, and I'll tell you where a website or an automation could save you time. To open your file: what kind of business do you run?",
    choices: ["Accommodation & concierge", "Restaurant & bar", "Shop & rental", "Trades & construction", "Real estate", "Health & services"],
    free: "Or describe your business…",
  },
  {
    key: "tensions",
    ask: "Noted. Now tell me where it hurts right now. Pick everything that applies.",
    choices: [
      "Too many repetitive messages and calls",
      "Bookings and scheduling",
      "Quotes, invoices and reminders",
      "Google reviews and reputation",
      "No website, or an outdated one",
      "Foreign customers, translations",
    ],
    multi: true,
    free: "Something else? Type it here…",
  },
  {
    key: "taille",
    ask: "How many people are on the team? (just taking the organisation's blood pressure)",
    choices: ["Just me", "2 to 5", "6 to 20", "More than 20"],
  },
  {
    key: "outils",
    ask: "What's your current treatment? I mean: which software do you use every day (bookings, till, quotes, calendar, messaging…)?",
    choices: [],
    free: "E.g. Lodgify, Zenchef, Obat, Google Calendar…",
    skip: "None / not sure",
  },
  {
    key: "precision",
    ask: "Last question before the prescription: in one sentence, what takes up most of your time in a typical week?",
    choices: [],
    free: "E.g. I answer the same guest questions every evening…",
    skip: "Skip",
  },
];

export const questionsFor = (locale: "fr" | "en") => (locale === "en" ? questionsEn : questions);

export const emptyProfile: Profile = { secteur: "", tensions: [], taille: "", outils: "", precision: "" };

export const LIMITS = { field: 300, messages: 14, userText: 800 };

export function cleanProfile(input: unknown): Profile | null {
  if (!input || typeof input !== "object") return null;
  const p = input as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, LIMITS.field).trim() : "");
  const profile: Profile = {
    secteur: str(p.secteur),
    tensions: Array.isArray(p.tensions) ? p.tensions.slice(0, 10).map(str).filter(Boolean) : [],
    taille: str(p.taille),
    outils: str(p.outils),
    precision: str(p.precision),
  };
  return profile.secteur ? profile : null;
}

export function profileToText(p: Profile) {
  return [
    `Secteur : ${p.secteur}`,
    `Points de tension : ${p.tensions.join(", ") || "non précisé"}`,
    `Taille de l'équipe : ${p.taille || "non précisée"}`,
    `Outils actuels : ${p.outils || "non précisés"}`,
    `Ce qui prend le plus de temps : ${p.precision || "non précisé"}`,
  ].join("\n");
}
