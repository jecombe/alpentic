// Marchés publics (BOAMP, API publique) : avis parus en Savoie qui touchent au numérique.

const API = "https://www.boamp.fr/api/explore/v2.1/catalog/datasets/boamp/records";
// On s'appuie sur la classification de BOAMP plutôt que sur des mots du titre : la recherche plein
// texte rapproche « automatisation » d'« automate » ou « comptage automatisé », et « application »
// ou « numérique » ramènent des travaux et des fournitures sans rapport.
const DESCRIPTEURS = ["Site internet", "Informatique (prestations de services)", "Logiciel", "Progiciel", "Informatique (assistance)"];
const KEYWORDS = ["site internet", "site web", "intelligence artificielle", "chatbot"];

export type Tender = {
  externalId: string;
  title: string;
  buyer: string | null;
  url: string | null;
  deadline: string | null;
  publishedOn: string;
  departments: string[];
};

type ApiRecord = {
  idweb: string;
  objet: string;
  nomacheteur: string | null;
  url_avis: string | null;
  datelimitereponse: string | null;
  dateparution: string;
  code_departement: string[] | null;
};

export function buildWhere(department: string, since: string) {
  const kinds = DESCRIPTEURS.map((d) => `descripteur_libelle="${d}"`).join(" OR ");
  const words = KEYWORDS.map((k) => `search(objet,"${k}")`).join(" OR ");
  // Les marchés de travaux (génie civil, installation) ne sont jamais pour Alpentic
  return `code_departement="${department}" AND dateparution>="${since}" AND NOT type_marche="TRAVAUX" AND (${kinds} OR ${words})`;
}

export async function fetchTenders(
  opts: { department?: string; since: string; fetchImpl?: typeof fetch },
): Promise<Tender[]> {
  const doFetch = opts.fetchImpl ?? fetch;
  const url = new URL(API);
  url.searchParams.set("where", buildWhere(opts.department ?? "73", opts.since));
  url.searchParams.set("select", "idweb,objet,nomacheteur,url_avis,datelimitereponse,dateparution,code_departement");
  url.searchParams.set("order_by", "dateparution desc");
  url.searchParams.set("limit", "50");
  const res = await doFetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`BOAMP : HTTP ${res.status}`);
  const data = (await res.json()) as { results: ApiRecord[] };
  return data.results.map((r) => ({
    externalId: r.idweb,
    title: r.objet,
    buyer: r.nomacheteur,
    url: r.url_avis,
    deadline: r.datelimitereponse,
    publishedOn: r.dateparution,
    departments: r.code_departement ?? [],
  }));
}
