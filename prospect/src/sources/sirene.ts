// Annuaire des entreprises (API publique, gratuite) : recherche-entreprises.api.gouv.fr
// On garde les établissements ouverts situés dans la commune, en écartant les grandes
// chaînes (beaucoup d'établissements) qui ne sont pas des clients pour un studio local.

const API = "https://recherche-entreprises.api.gouv.fr/search";
const MAX_BRANCHES = 4;
const PAUSE_MS = 180; // la limite publique est de 7 requêtes par seconde

export type Establishment = {
  siret: string;
  name: string;
  legalName: string;
  naf: string;
  communeCode: string;
  commune: string;
  address: string;
  openedOn: string | null;
};

type ApiEtab = {
  siret: string;
  adresse: string | null;
  libelle_commune: string | null;
  commune: string | null;
  date_creation: string | null;
  activite_principale: string | null;
  liste_enseignes: string[] | null;
  nom_commercial: string | null;
  etat_administratif: string;
};

type ApiResult = {
  nom_complet: string;
  nombre_etablissements_ouverts: number;
  matching_etablissements: ApiEtab[];
};

type ApiPage = { results: ApiResult[]; total_pages: number };

// Noms officiels (geo.api.gouv.fr) : l'annuaire écrit la même commune de plusieurs façons
export const COMMUNE_NAMES: Record<string, string> = {
  "73054": "Bourg-Saint-Maurice", "73285": "Séez", "73232": "Sainte-Foy-Tarentaise", "73176": "Montvalezan",
  "73296": "Tignes", "73304": "Val-d'Isère", "73323": "Villaroger", "73197": "Peisey-Nancroix",
  "73142": "Landry", "73006": "Aime-la-Plagne", "73150": "La Plagne Tarentaise", "73181": "Moûtiers",
  "73015": "Les Allues", "73227": "Courchevel", "73257": "Les Belleville", "73071": "Champagny-en-Vanoise",
  "73055": "Bozel", "73206": "Pralognan-la-Vanoise", "73057": "Brides-les-Bains",
};

const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s'’\-(])\p{L}/gu, (m) => m.toUpperCase())
    .replace(/\b(Sas|Sarl|Sci|Snc|Eurl|Sasu)\b/g, (m) => m.toUpperCase());

export function toEstablishments(page: ApiPage, communes: Set<string>, nafs: Set<string>): Establishment[] {
  const out: Establishment[] = [];
  for (const r of page.results) {
    if (r.nombre_etablissements_ouverts > MAX_BRANCHES) continue;
    for (const e of r.matching_etablissements) {
      if (e.etat_administratif !== "A" || !e.commune || !communes.has(e.commune)) continue;
      if (!e.activite_principale || !nafs.has(e.activite_principale)) continue;
      const trade = e.nom_commercial ?? e.liste_enseignes?.[0] ?? null;
      out.push({
        siret: e.siret,
        name: title(trade ?? r.nom_complet),
        legalName: r.nom_complet,
        naf: e.activite_principale,
        communeCode: e.commune,
        commune: COMMUNE_NAMES[e.commune] ?? title(e.libelle_commune ?? ""),
        address: e.adresse ?? "",
        openedOn: e.date_creation,
      });
    }
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchCommune(
  communeCode: string,
  nafs: string[],
  opts: { maxPages?: number; fetchImpl?: typeof fetch } = {},
): Promise<Establishment[]> {
  const doFetch = opts.fetchImpl ?? fetch;
  const all: Establishment[] = [];
  const keepCommunes = new Set([communeCode]);
  const keepNafs = new Set(nafs);
  for (let page = 1; page <= (opts.maxPages ?? 40); page++) {
    const url = new URL(API);
    url.searchParams.set("code_commune", communeCode);
    url.searchParams.set("activite_principale", nafs.join(","));
    url.searchParams.set("etat_administratif", "A");
    url.searchParams.set("per_page", "25");
    url.searchParams.set("page", String(page));
    let res = await doFetch(url, { headers: { accept: "application/json" } });
    if (res.status === 429) {
      await sleep(2000);
      res = await doFetch(url, { headers: { accept: "application/json" } });
    }
    if (!res.ok) throw new Error(`Annuaire des entreprises : HTTP ${res.status} pour ${communeCode}`);
    const data = (await res.json()) as ApiPage;
    all.push(...toEstablishments(data, keepCommunes, keepNafs));
    if (page >= data.total_pages) break;
    await sleep(PAUSE_MS);
  }
  return all;
}
