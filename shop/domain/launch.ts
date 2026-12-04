// Offre de lancement : un prix réduit par offre, limité dans le temps et en nombre de clients.
// À la date de fin, ou quand les places sont prises, le prix normal revient tout seul.
import type { Offer } from "./offer.ts";
import type { Settings } from "./settings.ts";

export type LaunchState = {
  active: boolean;
  // Places restantes (null : pas de limite en nombre)
  remaining: number | null;
  // Dernier jour de l'offre, inclus (AAAA-MM-JJ), ou null : pas de date de fin
  endsOn: string | null;
};

// `used` : commandes déjà passées au prix de lancement (hors commandes annulées)
export function launchState(s: Pick<Settings, "launchEndsOn" | "launchSlots">, now: Date, used: number): LaunchState {
  const endsOn = s.launchEndsOn;
  const remaining = s.launchSlots === null ? null : Math.max(0, s.launchSlots - used);
  // L'offre court jusqu'à la fin du dernier jour, heure de Paris
  const notOver = endsOn !== null && now.getTime() < endOfDayParis(endsOn).getTime();
  const configured = endsOn !== null || s.launchSlots !== null;
  return { active: configured && (endsOn === null || notOver) && (remaining === null || remaining > 0), remaining, endsOn };
}

function endOfDayParis(day: string): Date {
  // Minuit le lendemain à Paris : UTC+1 en hiver, UTC+2 en été. On prend UTC+1 : l'offre dure
  // au pire une heure de plus en été, jamais moins.
  const d = new Date(`${day}T00:00:00+01:00`);
  return new Date(d.getTime() + 864e5);
}

// Prix hors taxes appliqué à une commande passée maintenant
export function priceNow(o: Pick<Offer, "priceCents" | "launchPriceCents">, launch: LaunchState): { cents: number; launch: boolean } {
  if (launch.active && o.launchPriceCents !== null && o.launchPriceCents < o.priceCents) return { cents: o.launchPriceCents, launch: true };
  return { cents: o.priceCents, launch: false };
}
