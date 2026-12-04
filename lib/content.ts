export const BRAND = "Alpentic";
export const EMAIL = "contact@alpentic.com";

export type Offer = {
  name: string;
  price: string;
  // Prix de départ : affiché « à partir de », le prix exact vient avec le devis
  from?: boolean;
  // Ce qu'on obtient concrètement au prix de départ, pour que le « à partir de » ne fasse pas peur
  example?: string;
  pitch: string;
  includes: string[];
  tag?: string;
};

// Libellé du prix de départ, dans les deux langues
export const FROM_LABEL = { fr: "à partir de", en: "from" } as const;

export const webOffers: Offer[] = [
  {
    name: "Page de lancement",
    price: "490 €",
    pitch: "Une page sur mesure, en ligne en 7 jours. Pour lancer une activité, un projet ou un événement.",
    includes: ["Une page sur mesure", "Formulaire de contact", "Adaptée au mobile", "Référencement de base inclus", "Commandé en ligne, en ligne en 7 jours"],
  },
  {
    name: "Site vitrine",
    price: "1 290 €",
    pitch: "Le site complet d'une entreprise locale, facile à mettre à jour.",
    includes: ["Jusqu'à 5 pages", "Référencement poussé : local, fiche Google, Search Console", "Version anglaise en option", "Prise en main pour le modifier vous-même", "En option : vos demandes envoyées dans votre CRM (+190 €)"],
    tag: "Le plus demandé",
  },
  {
    name: "Sur mesure",
    price: "2 500 €",
    from: true,
    example: "Exemple : réservation en ligne avec paiement d'acompte, sur un site de 5 pages.",
    pitch: "Quand le site doit travailler : réserver, vendre, gérer.",
    includes: ["Réservation ou paiement en ligne", "Boutique", "Espace client ou CRM sur mesure", "Connexion à vos outils", "Référencement poussé inclus", "En option : automatisation IA"],
  },
];

// Ce qui se paie après la mise en ligne : affiché sous les offres, pour qu'il n'y ait aucune surprise
export type Recurring = { name: string; price: string; text: string; tag?: string };
export type RecurringBlock = { title: string; intro: string; items: Recurring[] };

export const webAfter: RecurringBlock = {
  title: "Après la mise en ligne",
  intro: "Un site doit être hébergé pour rester en ligne. Vous choisissez l'une des deux formules, et vous pouvez changer quand vous voulez.",
  items: [
    {
      name: "Hébergement",
      price: "100 €/an",
      text: "Votre site en ligne, rapide et sécurisé : nom de domaine, certificat de sécurité, sauvegardes et mises à jour compris. Les modifications sont faites à la demande, sur devis.",
      tag: "Obligatoire, le minimum",
    },
    {
      name: "Suivi",
      price: "49 €/mois",
      text: "Tout l'hébergement, plus jusqu'à 1 h de modifications par mois (textes, photos, horaires, petites évolutions). L'heure ne se reporte pas d'un mois sur l'autre. Sans engagement : vous pouvez revenir à l'hébergement seul.",
    },
  ],
};

export const iaAfter: RecurringBlock = {
  title: "Après la mise en place",
  intro: "Chaque automatisation est garantie 30 jours après la livraison : si quelque chose ne marche pas, je corrige gratuitement. Ensuite, vous choisissez. Tout est chiffré dans le devis, avant de commencer.",
  items: [
    {
      name: "Frais d'usage",
      price: "10 à 50 €/mois",
      text: "L'IA (OpenAI, Anthropic…) et les outils comme Make ou n8n se paient à l'usage. Vous les réglez directement, sur votre propre compte, au prix du fournisseur : je ne prends rien dessus. Le montant dépend des outils et du volume, je l'estime dans le devis.",
      tag: "Payé à vos fournisseurs",
    },
    {
      name: "Maintenance",
      price: "dès 49 €/mois",
      text: "Facultative, sans engagement. Pour 1 à 2 automatisations : je les surveille, je les répare si un outil change, jusqu'à 1 h par mois. Sans maintenance, une réparation se règle au tarif horaire.",
    },
    {
      name: "Maintenance de l'assistant",
      price: "79 €/mois",
      text: "Facultative, sans engagement. Je tiens ses réponses à jour (horaires, tarifs, nouveautés) et je vous envoie chaque semaine les questions posées par vos clients.",
    },
  ],
};

export const iaPillars = [
  { t: "Je fais marcher vos outils", d: "Lodgify, Zenchef, Obat… Vos logiciels savent déjà faire bien plus que ce que vous en utilisez. J'active leurs fonctions automatiques, je les règle et je les teste avec vous." },
  { t: "Je connecte le reste", d: "Vos outils ne se parlent pas entre eux. Je les relie pour que l'info passe toute seule, du formulaire à la facture." },
  { t: "Disponible à distance", d: "Basé en Savoie, je travaille avec vous en visio, au téléphone ou par message, où que vous soyez. Un interlocuteur qui suit votre dossier, pas un ticket support." },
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
    price: "290 €",
    from: true,
    example: "Exemple : formulaire de commande sur votre site Wix, en français et en anglais, avec confirmation automatique.",
    pitch: "J'active les fonctions automatiques des logiciels que vous payez déjà.",
    includes: ["Réglage de vos outils actuels", "Vos infos locales en français et en anglais", "Tests avec vous", "Prise en main"],
  },
  {
    name: "Automatisation",
    price: "490 €",
    from: true,
    example: "Exemple : une demande sur votre site devient un devis envoyé au client, avec relance s'il ne répond pas.",
    pitch: "Vos outils se passent l'info tout seuls. Prix par workflow.",
    includes: ["Formulaire → devis → relance", "Planning, avis, factures", "Make, n8n ou Zapier", "Documentation claire", "Garantie 30 jours"],
  },
  {
    name: "Assistant sur votre site",
    price: "790 €",
    from: true,
    example: "Exemple : un assistant qui répond aux questions pratiques (accès, horaires, tarifs) à partir de vos documents.",
    pitch: "Il répond à vos clients jour et nuit, à partir de vos documents.",
    includes: ["Français et anglais", "Basé sur vos infos, pas sur internet", "Vous passe la main si besoin", "Garantie 30 jours"],
  },
  {
    name: "Référent technique",
    price: "90 €/h",
    pitch: "Un expert à l'heure, quand vous en avez besoin.",
    includes: ["Conseil, réglages, dépannage", "À distance, où que vous soyez", "Sur place en Savoie si besoin", "Facturé par tranche de 30 min"],
  },
];

export const cases = [
  {
    who: "Conciergerie",
    size: "12 chalets",
    before: "40 messages par jour aux périodes chargées. Le code wifi, la navette, l'heure d'arrivée… et des réponses envoyées à 23h.",
    fix: "J'active les réponses automatiques du logiciel de réservation déjà en place et je lui écris une base d'infos locales : navettes, forfaits, ESF, parkings, numéros utiles. Messages d'arrivée et de départ automatiques.",
    goal: "La majorité des questions traitées sans vous, en anglais comme en français.",
    tools: ["Lodgify / Hostaway", "Base locale FR/EN", "WhatsApp"],
  },
  {
    who: "Loueur de ski",
    size: "1 magasin, 6 vendeurs",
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

// Exemples côté sites web : ce qu'un nouveau site change, montrés quand l'onglet « Sites web » est choisi
export const webCases: typeof cases = [
  {
    who: "Moniteur de ski indépendant",
    size: "Seul, à son compte",
    before: "Pas de site : les clients le trouvent par le bouche-à-oreille, réservent par SMS, et les créneaux se croisent.",
    fix: "Un site d'une page, en français et en anglais, avec ses cours, ses tarifs et un formulaire de réservation. Commandé en ligne, en ligne la semaine suivante.",
    goal: "Trouvé sur Google dès le premier hiver, réservations au même endroit.",
    tools: ["Page de lancement", "Fiche Google", "Formulaire de réservation"],
  },
  {
    who: "Chambres d'hôtes",
    size: "5 chambres",
    before: "Tout passe par les plateformes, qui prennent 15 à 18 % de chaque réservation. L'ancien site n'est plus mis à jour depuis 2019.",
    fix: "Un site vitrine refait, rapide sur téléphone, avec photos, disponibilités et réservation en direct. Les plateformes restent, mais ne sont plus le seul chemin.",
    goal: "Une partie des réservations en direct, sans commission.",
    tools: ["Site vitrine", "Réservation directe", "FR / EN"],
  },
  {
    who: "Boulangerie-épicerie",
    size: "Commerce de village",
    before: "Les horaires changent selon les périodes et personne ne les trouve. Le téléphone sonne pour demander si c'est ouvert.",
    fix: "Une page claire avec horaires, commandes de pain pour les chalets et plan d'accès, reliée à la fiche Google. Les horaires se changent en deux clics.",
    goal: "Moins d'appels, des commandes de chalets la veille au soir.",
    tools: ["Page de lancement", "Fiche Google", "Commandes en ligne"],
  },
  {
    who: "Bar-restaurant",
    size: "Refonte d'un vieux site",
    before: "Site lent, illisible sur téléphone, carte en PDF. Les touristes abandonnent avant de trouver le menu.",
    fix: "Refonte complète : carte lisible en 4 langues, photos, réservation et lien vers les avis. L'aperçu est testé par l'équipe avant la mise en ligne.",
    goal: "Un site qui s'ouvre en une seconde et donne envie de réserver.",
    tools: ["Refonte", "Carte multilingue", "Réservation"],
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
    name: "Launch page",
    price: "€490",
    pitch: "One custom page, live in 7 days. To launch a business, a project or an event.",
    includes: ["One custom page", "Contact form", "Mobile-ready", "Basic SEO included", "Ordered online, live in 7 days"],
  },
  {
    name: "Business website",
    price: "€1,290",
    pitch: "A complete website for a local business, easy to update yourself.",
    includes: ["Up to 5 pages", "Advanced SEO: local, Google Business profile, Search Console", "French version as an option", "Training so you can edit it yourself", "Optional: enquiries sent to your CRM (+€190)"],
    tag: "Most requested",
  },
  {
    name: "Custom build",
    price: "€2,500",
    from: true,
    example: "Example: online booking with a deposit payment, on a 5-page website.",
    pitch: "When the website has to work: bookings, sales, management.",
    includes: ["Online booking or payment", "Online shop", "Customer area or custom CRM", "Connected to your tools", "Advanced SEO included", "Optional: AI automation"],
  },
];

const webAfterEn: RecurringBlock = {
  title: "Once your website is live",
  intro: "A website needs hosting to stay online. You pick one of the two plans, and you can switch whenever you like.",
  items: [
    {
      name: "Hosting",
      price: "€100/year",
      text: "Your website online, fast and secure: domain name, security certificate, backups and updates included. Changes are made on request, quoted first.",
      tag: "Required, the minimum",
    },
    {
      name: "Care plan",
      price: "€49/month",
      text: "Everything in hosting, plus up to 1 hour of changes a month (text, photos, opening hours, small additions). Unused time doesn't carry over. No commitment: you can go back to hosting only.",
    },
  ],
};

const iaAfterEn: RecurringBlock = {
  title: "Once it's set up",
  intro: "Every automation comes with a 30-day guarantee after delivery: if something doesn't work, I fix it for free. After that, it's your choice. Everything is costed in the quote, before we start.",
  items: [
    {
      name: "Running costs",
      price: "€10–50/month",
      text: "AI (OpenAI, Anthropic…) and tools like Make or n8n are paid by usage. You pay them directly, on your own account, at the provider's price: I take nothing on top. The amount depends on the tools and volume; I estimate it in the quote.",
      tag: "Paid to your providers",
    },
    {
      name: "Maintenance",
      price: "from €49/month",
      text: "Optional, no commitment. For 1 or 2 automations: I monitor them and fix them if a tool changes, up to 1 hour a month. Without it, a fix is billed at the hourly rate.",
    },
    {
      name: "Assistant maintenance",
      price: "€79/month",
      text: "Optional, no commitment. I keep its answers up to date (opening hours, prices, news) and send you the questions your customers asked every week.",
    },
  ],
};

const iaPillarsEn: typeof iaPillars = [
  { t: "I make your tools work", d: "Lodgify, Zenchef, Obat… Your software can already do far more than you use it for. I switch on its automatic features, set them up and test them with you." },
  { t: "I connect the rest", d: "Your tools don't talk to each other. I link them so information flows on its own, from the enquiry form to the invoice." },
  { t: "Available remotely", d: "Based in Savoie, France, I work with you by video call, phone or message, wherever you are. Someone who follows your project, not a support ticket." },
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
    price: "€290",
    from: true,
    example: "Example: an order form on your Wix website, in English and French, with automatic confirmation.",
    pitch: "I switch on the automatic features of the software you already pay for.",
    includes: ["Your current tools configured", "Your local info in English and French", "Tested with you", "Hands-on training"],
  },
  {
    name: "Automation",
    price: "€490",
    from: true,
    example: "Example: an enquiry on your website becomes a quote sent to the customer, with a follow-up if they don't reply.",
    pitch: "Your tools pass information to each other. Priced per workflow.",
    includes: ["Form → quote → follow-up", "Schedule, reviews, invoices", "Make, n8n or Zapier", "Clear documentation", "30-day guarantee"],
  },
  {
    name: "Assistant on your website",
    price: "€790",
    from: true,
    example: "Example: an assistant that answers practical questions (access, opening hours, prices) from your own documents.",
    pitch: "It answers your customers day and night, from your own documents.",
    includes: ["English and French", "Based on your info, not the internet", "Hands over to you when needed", "30-day guarantee"],
  },
  {
    name: "Technical partner",
    price: "€90/h",
    pitch: "An expert by the hour, whenever you need one.",
    includes: ["Advice, setup, troubleshooting", "Remotely, wherever you are", "On site in Savoie if needed", "Billed in 30-minute blocks"],
  },
];

const casesEn: typeof cases = [
  {
    who: "Concierge service",
    size: "12 chalets",
    before: "40 messages a day at busy times. The wifi code, the shuttle, check-in time… and replies sent at 11pm.",
    fix: "I switch on automatic replies in the booking software already in place and write it a local knowledge base: shuttles, lift passes, ski school, parking, useful numbers. Automatic arrival and departure messages.",
    goal: "Most questions handled without you, in English as well as French.",
    tools: ["Lodgify / Hostaway", "Local FR/EN knowledge base", "WhatsApp"],
  },
  {
    who: "Ski rental shop",
    size: "1 shop, 6 sales staff",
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

const webCasesEn: typeof cases = [
  {
    who: "Independent ski instructor",
    size: "Self-employed",
    before: "No website: clients find him by word of mouth, book by text, and time slots get mixed up.",
    fix: "A one-page website in English and French, with lessons, prices and a booking form. Ordered online, live the following week.",
    goal: "Found on Google from the first winter, bookings in one place.",
    tools: ["Launch page", "Google profile", "Booking form"],
  },
  {
    who: "Bed and breakfast",
    size: "5 rooms",
    before: "Everything goes through booking platforms that take 15 to 18% of each stay. The old website hasn't been updated since 2019.",
    fix: "A rebuilt business website, fast on phones, with photos, availability and direct booking. The platforms stay, but they're no longer the only way in.",
    goal: "Part of the bookings direct, with no commission.",
    tools: ["Business website", "Direct booking", "EN / FR"],
  },
  {
    who: "Village bakery and grocery",
    size: "Village shop",
    before: "Opening hours change throughout the year and nobody can find them. The phone rings to ask whether it's open.",
    fix: "A clear page with opening hours, bread orders for chalets and directions, linked to the Google profile. Hours change in two clicks.",
    goal: "Fewer calls, chalet orders placed the night before.",
    tools: ["Launch page", "Google profile", "Online orders"],
  },
  {
    who: "Bar-restaurant",
    size: "Rebuilding an old website",
    before: "Slow website, unreadable on phones, menu as a PDF. Tourists give up before finding it.",
    fix: "A full rebuild: a readable menu in 4 languages, photos, booking and a link to reviews. The team tests the preview before it goes live.",
    goal: "A website that opens in a second and makes people want to book.",
    tools: ["Rebuild", "Multilingual menu", "Booking"],
  },
];

const stepsEn: typeof steps = [
  { t: "We talk", d: "A free call to understand your needs. Video, phone, or over a coffee." },
  { t: "A fixed price", d: "A clear quote with the timeline and what's included." },
  { t: "It goes live", d: "Delivery, training, follow-up. Everything belongs to you." },
];

const byLocale = {
  fr: { webOffers, webAfter, iaAfter, iaOffers, iaPillars, cases, webCases, steps },
  en: { webOffers: webOffersEn, webAfter: webAfterEn, iaAfter: iaAfterEn, iaOffers: iaOffersEn, iaPillars: iaPillarsEn, cases: casesEn, webCases: webCasesEn, steps: stepsEn },
};

export const contentFor = (locale: "fr" | "en") => byLocale[locale];
