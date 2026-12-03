export const BRAND = "Alpentic";
export const EMAIL = "contact@alpentic.com";

export type Offer = {
  name: string;
  price: string;
  pitch: string;
  includes: string[];
  tag?: string;
};

export const webOffers: Offer[] = [
  {
    name: "Page de lancement",
    price: "490 €",
    pitch: "Pour lancer une activité, une saison ou un événement.",
    includes: ["Une page sur mesure", "Formulaire de contact", "Adaptée au mobile", "En ligne en une semaine"],
  },
  {
    name: "Site vitrine",
    price: "990 €",
    pitch: "Le site complet d'une entreprise locale, facile à mettre à jour.",
    includes: ["Jusqu'à 5 pages", "Référencement local et fiche Google", "Version anglaise en option", "Prise en main pour le modifier vous-même"],
    tag: "Le plus demandé",
  },
  {
    name: "Sur mesure",
    price: "2 500 €+",
    pitch: "Quand le site doit travailler : réserver, vendre, gérer.",
    includes: ["Réservation ou paiement en ligne", "Boutique", "Espace client", "Connexion à vos outils"],
  },
  {
    name: "Suivi",
    price: "29 €/mois",
    pitch: "Je m'occupe de tout, vous n'y pensez plus.",
    includes: ["Hébergement rapide", "Sauvegardes et mises à jour", "Petites retouches incluses", "Sans engagement"],
  },
];

export const iaPillars = [
  { t: "Je fais marcher vos outils", d: "Lodgify, Zenchef, Obat… La plupart de vos logiciels ont déjà de l'IA. Je l'active, je la configure et je la teste avec vous." },
  { t: "Je connecte le reste", d: "Vos outils ne se parlent pas entre eux. Je les relie pour que l'info passe toute seule, du formulaire à la facture." },
  { t: "Je me déplace en Savoie", d: "Basé à Bourg-Saint-Maurice, je viens chez vous pour régler et dépanner. Un interlocuteur qui connaît votre saison, pas un ticket support." },
];

export const iaOffers: Offer[] = [
  {
    name: "Appel découverte",
    price: "Offert",
    pitch: "On analyse vos besoins ensemble, puis je vous envoie un devis chiffré.",
    includes: ["30 à 45 minutes, en visio ou par téléphone", "Le tour de vos outils et de vos journées", "Les pistes qui font gagner le plus de temps", "Un devis clair sous 48h, sans engagement"],
    tag: "Pour commencer",
  },
  {
    name: "Mise en place",
    price: "290 €+",
    pitch: "J'active l'IA des logiciels que vous payez déjà.",
    includes: ["Réglage de vos outils actuels", "Vos infos locales en français et en anglais", "Tests avec vous", "Prise en main"],
  },
  {
    name: "Automatisation",
    price: "490 €+",
    pitch: "Vos outils se passent l'info tout seuls. Prix par workflow.",
    includes: ["Formulaire → devis → relance", "Planning, avis, factures", "Make, n8n ou Zapier", "Documentation claire"],
  },
  {
    name: "Assistant sur votre site",
    price: "790 €+",
    pitch: "Il répond à vos clients jour et nuit, à partir de vos documents.",
    includes: ["Français et anglais", "Basé sur vos infos, pas sur internet", "Vous passe la main si besoin", "Les questions posées, chaque semaine"],
  },
  {
    name: "Référent technique",
    price: "200 €/h",
    pitch: "Un expert à l'heure, quand vous en avez besoin.",
    includes: ["Conseil, réglages, dépannage", "À distance ou chez vous en Savoie", "Frais de déplacement en sus", "Sans abonnement ni engagement"],
  },
];

export const cases = [
  {
    who: "Conciergerie",
    size: "12 chalets",
    before: "40 messages par jour en saison. Le code wifi, la navette, l'heure d'arrivée… et des réponses envoyées à 23h.",
    fix: "J'active l'IA du logiciel de réservation déjà en place et je lui écris une base d'infos locales : navettes, forfaits, ESF, parkings, numéros utiles. Messages d'arrivée et de départ automatiques.",
    goal: "La majorité des questions traitées sans vous, en anglais comme en français.",
    tools: ["Lodgify / Hostaway", "Base locale FR/EN", "WhatsApp"],
  },
  {
    who: "Loueur de ski",
    size: "1 magasin, 6 saisonniers",
    before: "Le téléphone sonne en plein rush du samedi pour demander les horaires et les tarifs. Les réservations en ligne arrivent par mail et sont recopiées à la main.",
    fix: "Les réservations du site arrivent directement dans le planning, avec confirmation et rappel au client la veille. Une FAQ intelligente sur le site répond aux questions de tarifs.",
    goal: "Moins d'appels pendant le rush, zéro réservation oubliée.",
    tools: ["Site web", "Make / n8n", "SMS & e-mail"],
  },
  {
    who: "Restaurant",
    size: "60 couverts",
    before: "Carte en français seulement, avis Google sans réponse depuis des mois, réservations prises au téléphone pendant le service.",
    fix: "Carte traduite et tenue à jour en 4 langues. Chaque lundi, des brouillons de réponse aux avis à valider en 5 minutes. Le standard IA activé sur l'outil de réservation existant.",
    goal: "Plus d'appels pendant le service, des avis qui ont tous une réponse.",
    tools: ["Zenchef / TheFork", "Google Business", "Traduction IA"],
  },
  {
    who: "Artisan",
    size: "Plombier, 3 salariés",
    before: "Les devis sont tapés le soir, deux jours après la visite. Les factures impayées sont relancées quand on y pense.",
    fix: "Je choisis avec vous un logiciel de devis vocal, j'importe votre catalogue de prix et votre modèle. Les devis sans réponse et les factures sont relancés automatiquement.",
    goal: "Le devis part le jour même, dicté depuis le camion.",
    tools: ["Obat / Devyz", "Catalogue de prix", "Relances auto"],
  },
  {
    who: "Agence immobilière",
    size: "2 agents",
    before: "Chaque annonce prend une heure à rédiger, puis à traduire. Les demandes arrivent de partout, sans tri.",
    fix: "L'annonce est rédigée en français et en anglais à partir de vos notes de visite. Les demandes entrantes sont triées et qualifiées, avec une réponse type prête à partir.",
    goal: "Une annonce en ligne en 15 minutes au lieu d'une heure.",
    tools: ["Claude / ChatGPT", "Boîte mail", "Logiciel d'agence"],
  },
];

export const steps = [
  { t: "On se parle", d: "Un appel gratuit pour analyser vos besoins. En visio, au téléphone ou autour d'un café." },
  { t: "Un prix fixe", d: "Un devis clair avec le délai et ce qui est inclus." },
  { t: "C'est en ligne", d: "Livraison, prise en main, suivi. Tout vous appartient." },
];
