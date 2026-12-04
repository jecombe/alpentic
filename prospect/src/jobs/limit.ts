// Limite de l'abonnement Claude, par exemple :
// « Claude a renvoyé une erreur (success) : You've hit your 5-hour limit · resets 3:30am (Europe/Paris) »
// Quand elle tombe, l'agent se met en pause et prévient : c'est Jérémy qui relance.

export const isLimitError = (message: string) => /hit your .*limit|usage limit|rate.?limit|quota|limite atteinte/i.test(message);

// « 3:30am » → « 3h30 », « 10pm » → « 22h ». null si le message ne donne pas l'heure.
export function resetTime(message: string): string | null {
  const m = /resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(message);
  if (!m) return null;
  let hour = Number(m[1]);
  const ampm = m[3]?.toLowerCase();
  if (ampm === "pm" && hour < 12) hour += 12;
  if (ampm === "am" && hour === 12) hour = 0;
  if (hour > 23) return null;
  return `${hour}h${m[2] && m[2] !== "00" ? m[2] : ""}`;
}

// Cherche une erreur de limite dans les statistiques d'une tâche (champ `limit`, ou une erreur texte)
export function limitIn(stats: Record<string, unknown>): string | null {
  for (const v of Object.values(stats)) {
    if (typeof v === "string" && isLimitError(v)) return v;
  }
  return null;
}
