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
    name: "Site express",
    price: "490 €",
    pitch: "Une page sur mesure, en ligne en 7 jours. Pour lancer une activité, une saison ou un événement.",
    includes: ["Une page sur mesure", "Formulaire de contact", "Adaptée au mobile", "Commandé en ligne, en ligne en 7 jours"],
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
  { t: "Je fais marcher vos outils", d: "Lodgify, Zenchef, Obat… Vos logiciels savent déjà faire bien plus que ce que vous en utilisez. J'active leurs fonctions automatiques, je les règle et je les teste avec vous." },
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
    pitch: "J'active les fonctions automatiques des logiciels que vous payez déjà.",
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
    fix: "J'active les réponses automatiques du logiciel de réservation déjà en place et je lui écris une base d'infos locales : navettes, forfaits, ESF, parkings, numéros utiles. Messages d'arrivée et de départ automatiques.",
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
    fix: "Carte traduite et tenue à jour en 4 langues. Chaque lundi, des brouillons de réponse aux avis à valider en 5 minutes. Le standard automatique activé sur l'outil de réservation existant.",
    goal: "Plus d'appels pendant le service, des avis qui ont tous une réponse.",
    tools: ["Zenchef / TheFork", "Google Business", "Traduction auto"],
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

// ── English ──────────────────────────────────────────────────────────────────
// Même structure que la version française : TypeScript vérifie qu'il ne manque rien.

const webOffersEn: Offer[] = [
  {
    name: "Express website",
    price: "€490",
    pitch: "One custom page, live in 7 days. To launch a business, a season or an event.",
    includes: ["One custom page", "Contact form", "Mobile-ready", "Ordered online, live in 7 days"],
  },
  {
    name: "Business website",
    price: "€990",
    pitch: "A complete website for a local business, easy to update yourself.",
    includes: ["Up to 5 pages", "Local SEO and Google Business profile", "French version as an option", "Training so you can edit it yourself"],
    tag: "Most requested",
  },
  {
    name: "Custom build",
    price: "€2,500+",
    pitch: "When the website has to work: bookings, sales, management.",
    includes: ["Online booking or payment", "Online shop", "Customer area", "Connected to your tools"],
  },
  {
    name: "Care plan",
    price: "€29/month",
    pitch: "I look after everything, you never think about it.",
    includes: ["Fast hosting", "Backups and updates", "Small edits included", "No commitment"],
  },
];

const iaPillarsEn: typeof iaPillars = [
  { t: "I make your tools work", d: "Lodgify, Zenchef, Obat… Your software can already do far more than you use it for. I switch on its automatic features, set them up and test them with you." },
  { t: "I connect the rest", d: "Your tools don't talk to each other. I link them so information flows on its own, from the enquiry form to the invoice." },
  { t: "I come to you in Savoie", d: "Based in Bourg-Saint-Maurice, I come over to set things up and fix them. Someone who knows your season, not a support ticket." },
];

const iaOffersEn: Offer[] = [
  {
    name: "Discovery call",
    price: "Free",
    pitch: "We look at your needs together, then I send you a costed quote.",
    includes: ["30 to 45 minutes, video or phone", "A tour of your tools and your days", "The ideas that save the most time", "A clear quote within 48 hours, no commitment"],
    tag: "Start here",
  },
  {
    name: "Setup",
    price: "€290+",
    pitch: "I switch on the automatic features of the software you already pay for.",
    includes: ["Your current tools configured", "Your local info in English and French", "Tested with you", "Hands-on training"],
  },
  {
    name: "Automation",
    price: "€490+",
    pitch: "Your tools pass information to each other. Priced per workflow.",
    includes: ["Form → quote → follow-up", "Schedule, reviews, invoices", "Make, n8n or Zapier", "Clear documentation"],
  },
  {
    name: "Assistant on your website",
    price: "€790+",
    pitch: "It answers your customers day and night, from your own documents.",
    includes: ["English and French", "Based on your info, not the internet", "Hands over to you when needed", "A weekly summary of the questions asked"],
  },
  {
    name: "Technical partner",
    price: "€200/h",
    pitch: "An expert by the hour, whenever you need one.",
    includes: ["Advice, setup, troubleshooting", "Remote or on site in Savoie", "Travel costs extra", "No subscription or commitment"],
  },
];

const casesEn: typeof cases = [
  {
    who: "Concierge service",
    size: "12 chalets",
    before: "40 messages a day in peak season. The wifi code, the shuttle, check-in time… and replies sent at 11pm.",
    fix: "I switch on automatic replies in the booking software already in place and write it a local knowledge base: shuttles, lift passes, ski school, parking, useful numbers. Automatic arrival and departure messages.",
    goal: "Most questions handled without you, in English as well as French.",
    tools: ["Lodgify / Hostaway", "Local FR/EN knowledge base", "WhatsApp"],
  },
  {
    who: "Ski rental shop",
    size: "1 shop, 6 seasonal staff",
    before: "The phone rings during the Saturday rush to ask about opening hours and prices. Online bookings arrive by email and are copied by hand.",
    fix: "Website bookings land straight in the schedule, with a confirmation and a reminder to the customer the day before. A smart FAQ on the website answers pricing questions.",
    goal: "Fewer calls during the rush, no forgotten bookings.",
    tools: ["Website", "Make / n8n", "SMS & email"],
  },
  {
    who: "Restaurant",
    size: "60 covers",
    before: "Menu in French only, Google reviews unanswered for months, bookings taken by phone during service.",
    fix: "Menu translated and kept up to date in 4 languages. Every Monday, draft replies to reviews to approve in 5 minutes. The automatic phone assistant switched on in the existing booking tool.",
    goal: "No more calls during service, every review answered.",
    tools: ["Zenchef / TheFork", "Google Business", "Auto translation"],
  },
  {
    who: "Tradesman",
    size: "Plumber, 3 employees",
    before: "Quotes are typed up in the evening, two days after the visit. Unpaid invoices get chased when someone remembers.",
    fix: "We pick a voice-quoting app together, I import your price list and template. Unanswered quotes and invoices are chased automatically.",
    goal: "The quote goes out the same day, dictated from the van.",
    tools: ["Obat / Devyz", "Price list", "Automatic reminders"],
  },
  {
    who: "Estate agency",
    size: "2 agents",
    before: "Each listing takes an hour to write, then to translate. Enquiries arrive from everywhere, unsorted.",
    fix: "Listings are written in English and French from your viewing notes. Incoming enquiries are sorted and qualified, with a reply ready to send.",
    goal: "A listing online in 15 minutes instead of an hour.",
    tools: ["Claude / ChatGPT", "Mailbox", "Agency software"],
  },
];

const stepsEn: typeof steps = [
  { t: "We talk", d: "A free call to understand your needs. Video, phone, or over a coffee." },
  { t: "A fixed price", d: "A clear quote with the timeline and what's included." },
  { t: "It goes live", d: "Delivery, training, follow-up. Everything belongs to you." },
];

const byLocale = {
  fr: { webOffers, iaOffers, iaPillars, cases, steps },
  en: { webOffers: webOffersEn, iaOffers: iaOffersEn, iaPillars: iaPillarsEn, cases: casesEn, steps: stepsEn },
};

export const contentFor = (locale: "fr" | "en") => byLocale[locale];
