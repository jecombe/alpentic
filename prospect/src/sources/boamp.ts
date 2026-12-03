// Marchés publics (BOAMP, API publique) : avis parus en Savoie qui touchent au numérique.

const API = "https://www.boamp.fr/api/explore/v2.1/catalog/datasets/boamp/records";
const KEYWORDS = ["site internet", "site web", "numérique", "application", "intelligence artificielle", "chatbot", "logiciel", "automatisation"];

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
  const words = KEYWORDS.map((k) => `search(objet,"${k}")`).join(" OR ");
  return `code_departement="${department}" AND dateparution>="${since}" AND (${words})`;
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
