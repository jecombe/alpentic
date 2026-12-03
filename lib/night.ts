// Une nuit de saison simulée : ce que des agents mis en place par Alpentic font pendant que
// leurs propriétaires dorment. Sert au journal du hero et à la frise des cas concrets.

export type LogEntry = { time: string; who: string; did: string };

export const nightLog: LogEntry[] = [
  { time: "22:47", who: "Conciergerie, Les Arcs", did: "Code wifi et heure d'arrivée envoyés en anglais à la famille Wilson." },
  { time: "23:12", who: "Loueur de ski", did: "4 paires réservées en ligne, ajoutées au planning de samedi." },
  { time: "23:58", who: "Restaurant, Bourg", did: "Brouillon de réponse à un avis Google, prêt à valider lundi." },
  { time: "00:31", who: "Conciergerie, Les Arcs", did: "Horaires du funiculaire envoyés à un client qui arrive demain." },
  { time: "01:15", who: "Plombier, Moûtiers", did: "Devis n°218 relancé : sans réponse depuis 7 jours." },
  { time: "02:40", who: "Agence immobilière", did: "Demande de visite triée : acheteur sérieux, budget annoncé." },
  { time: "05:55", who: "Loueur de ski", did: "Rappel SMS envoyé à 12 clients pour le retrait de 8h." },
  { time: "06:30", who: "Restaurant, Bourg", did: "Carte du jour traduite en anglais, italien et néerlandais." },
];

export const nightLogEn: LogEntry[] = [
  { time: "22:47", who: "Concierge, Les Arcs", did: "Wifi code and check-in time sent to the Wilson family." },
  { time: "23:12", who: "Ski rental shop", did: "4 pairs booked online, added to Saturday's schedule." },
  { time: "23:58", who: "Restaurant, Bourg", did: "Draft reply to a Google review, ready to approve on Monday." },
  { time: "00:31", who: "Concierge, Les Arcs", did: "Funicular times sent to a guest arriving tomorrow." },
  { time: "01:15", who: "Plumber, Moûtiers", did: "Quote #218 chased: no reply for 7 days." },
  { time: "02:40", who: "Estate agency", did: "Viewing request sorted: serious buyer, budget stated." },
  { time: "05:55", who: "Ski rental shop", did: "SMS reminder sent to 12 customers for the 8am pick-up." },
  { time: "06:30", who: "Restaurant, Bourg", did: "Today's menu translated into English, Italian and Dutch." },
];

// Heure de chaque cas dans la frise, dans l'ordre de lib/content.ts → cases
export const caseHours = ["22:47", "23:12", "23:58", "01:15", "02:40"];
