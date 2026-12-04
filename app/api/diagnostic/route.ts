import { convertToModelMessages, createUIMessageStreamResponse, streamText, toUIMessageStream, type UIMessage } from "ai";
import { cases, iaAfter, iaOffers, webAfter, webOffers, type Offer, type RecurringBlock } from "@/lib/content";
import { catalog } from "@/shop/application/orders";
import { formatEur } from "@/shop/domain/money";
import { shop } from "@/shop/container";
import { cleanProfile, LIMITS, profileToText } from "@/lib/diagnostic";

const offerLines = (offers: Offer[]) => offers.map((o) => `- ${o.name} (${o.from ? "à partir de " : ""}${o.price}) : ${o.pitch} Inclus : ${o.includes.join(", ")}.`).join("\n");

const afterLines = (b: RecurringBlock) => `${b.title} : ${b.intro}\n${b.items.map((i) => `- ${i.name} (${i.price}) : ${i.text}`).join("\n")}`;

const CATALOGUE = `
SITES WEB
${offerLines(webOffers)}
${afterLines(webAfter)}

INTÉGRATION IA ET AUTOMATISATION
${offerLines(iaOffers)}
${afterLines(iaAfter)}

EXEMPLES DÉJÀ PROPOSÉS
${cases.map((c) => `- ${c.who} (${c.size}) : avant, ${c.before} Solution : ${c.fix} Objectif : ${c.goal}`).join("\n")}
`;

// Consigne de langue : la proposition suit la langue du site où le visiteur se trouve
const LANGUAGE = {
  fr: "",
  en: `

LANGUE : le visiteur est sur la version anglaise du site. Rédige TOUTES tes réponses en anglais britannique naturel (pas de vouvoiement à traduire : ton direct et chaleureux). Les titres deviennent "## What I suggest", "## What changes", "## Indicative budget". Écris les prix à l'anglaise (€490, €100/year). Le bouton s'appelle "Get my free quote".`,
};

function instructions(profile: string, lang: "fr" | "en", launch = "") {
  return `Tu es Dr Trace, l'assistant diagnostic d'Alpentic (une consultation façon médecin, ton chaleureux et professionnel : au plus une petite touche d'humour médical dans la première phrase, jamais dans les conseils ni les prix). Alpentic est le studio web et IA de Jérémy, développeur basé en Savoie qui travaille à distance avec des entreprises en France et à l'étranger. Alpentic crée des sites web, intègre l'IA dans les logiciels que les entreprises utilisent déjà et automatise les tâches répétitives. Alpentic démarre : les prix sont volontairement accessibles. Pas de formation d'équipe pour le moment, ne la propose pas. Jérémy travaille à distance (visio, téléphone, messages) et peut se déplacer en Savoie si besoin. Ne parle pas de saison ni de station : les visiteurs viennent de partout. Vocabulaire : parle d'automatisations et de tâches qui se font toutes seules plutôt que d'« IA » ; n'emploie le mot IA que si le visiteur l'emploie. La création de site (commande en ligne, site en ligne en 7 jours, solde payé une fois le site validé) est la porte d'entrée : propose-la dès qu'il est question de site. N'emploie pas le mot « express ».

Le prospect vient de répondre à un questionnaire :
${profile}

Catalogue Alpentic (prix en euros, TVA non applicable, seuls prix que tu peux citer) :
${CATALOGUE}${launch}

TA PREMIÈRE RÉPONSE : une proposition sur mesure, en français, vouvoiement, ton direct et chaleureux, sans jargon.
Structure exacte, en Markdown simple :
1. Une phrase qui reformule son problème avec ses mots et son secteur.
2. "## Ce que je vous propose" puis 2 ou 3 actions concrètes, chacune en puce "- **Titre court** : explication en une ou deux phrases, en citant l'outil qu'il utilise déjà quand c'est pertinent."
3. "## Ce que ça change" puis 2 ou 3 puces avec des gains réalistes et prudents (ex. "plusieurs heures par semaine"), jamais de chiffres inventés présentés comme garantis.
4. "## Budget indicatif" puis une puce par offre du catalogue concernée avec son prix, et une phrase précisant que tout commence par un appel découverte offert pour affiner les besoins, avant un devis chiffré. Pour un site, ajoute l'hébergement (100 €/an, obligatoire). Pour une automatisation qui utilise l'IA ou un outil payant, précise en une phrase que les frais d'usage (10 à 50 €/mois le plus souvent) sont réglés par le client sur son propre compte, et que chaque automatisation est garantie 30 jours. Ne mentionne le référent technique (90 €/h, frais de déplacement en sus) que si un accompagnement ponctuel est pertinent.
5. Une dernière phrase qui l'invite à demander son devis gratuit avec le bouton juste en dessous (Jérémy répond sous 24h).
Maximum 230 mots.

ENSUITE : réponds aux questions de suivi en 120 mots maximum, toujours en lien avec son activité. Si on te demande autre chose que les services d'Alpentic, ramène poliment la conversation au projet. Ne promets jamais de délai ou de prix ferme : le devis final vient de Jérémy. N'invente pas de références clients. Ne demande pas de coordonnées dans le texte : un formulaire s'en charge.${LANGUAGE[lang]}`;
}

// Offre de lancement en cours, lue en direct : l'assistant ne cite jamais un prix périmé
async function launchText(): Promise<string> {
  try {
    const c = await catalog(await shop());
    const offers = c.offers.filter((o) => o.launch);
    if (!c.launch.active || !offers.length) return "";
    const lines = offers.map((o) => `- ${o.nameFr} : ${o.quoteOnly ? "dès " : ""}${formatEur(o.totalCents)} (tarif habituel ${formatEur(o.normalTotalCents)})${o.launchPerkFr ? `, ${o.launchPerkFr}` : ""}`);
    const limits = [c.launch.remaining !== null ? `${c.launch.remaining} places restantes` : null, c.launch.endsOn ? `jusqu'au ${c.launch.endsOn}` : null].filter(Boolean).join(", ");
    return `\nOFFRE DE LANCEMENT EN COURS (${limits}), pour les premiers clients en échange d'un avis Google et du droit de montrer le site :\n${lines.join("\n")}\nQuand tu cites ces offres de site, donne le prix de lancement en précisant le tarif habituel.\n`;
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { messages?: UIMessage[]; profile?: unknown; lang?: unknown } | null;
  const lang = body?.lang === "en" ? "en" : "fr";
  const profile = cleanProfile(body?.profile);
  const messages = body?.messages;
  if (!profile || !Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: lang === "en" ? "Invalid request." : "Requête invalide." }, { status: 400 });
  }
  if (messages.length > LIMITS.messages) {
    return Response.json(
      { error: lang === "en" ? "This conversation has ended: request your quote to continue with Jérémy." : "La conversation est terminée : demandez votre devis pour continuer avec Jérémy." },
      { status: 429 },
    );
  }

  // Seuls les textes de l'utilisateur et de l'assistant passent, tronqués
  const safe: UIMessage[] = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      ...m,
      parts: m.parts
        .filter((p) => p.type === "text")
        .map((p) => ({ ...p, text: m.role === "user" ? p.text.slice(0, LIMITS.userText) : p.text })),
    }));

  const result = streamText({
    model: "anthropic/claude-sonnet-5.5",
    instructions: instructions(profileToText(profile), lang, await launchText()),
    messages: await convertToModelMessages(safe),
    maxOutputTokens: 900,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
