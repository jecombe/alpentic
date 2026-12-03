// Libellés lisibles des codes d'activité suivis (nomenclature NAF rév. 2)
const LABELS: Record<string, string> = {
  "55.10Z": "Hôtel",
  "55.20Z": "Hébergement touristique",
  "56.10A": "Restaurant",
  "56.10C": "Restauration rapide",
  "56.30Z": "Bar",
  "77.21Z": "Location de skis et matériel",
  "47.64Z": "Magasin de sport",
  "68.31Z": "Agence immobilière",
  "68.32A": "Gestion de biens, conciergerie",
  "79.90Z": "Réservation, activités",
  "93.29Z": "Loisirs, activités",
  "43.22A": "Plombier, chauffagiste",
  "43.21A": "Électricien",
  "96.02A": "Coiffeur",
};

export const nafLabel = (code: string | null) => (code ? (LABELS[code] ?? code) : "Activité inconnue");
