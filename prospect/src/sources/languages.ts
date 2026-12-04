// Vérifie en code si un site a une version anglaise. L'IA lit les pages via WebFetch, qui rend
// du texte sans le JavaScript : un sélecteur de langue chargé côté client (Next.js, RentalReady,
// Weglot…) lui échappe, et elle affirme à tort « site uniquement en français ».

const SIGNALS: RegExp[] = [
  /hreflang=["']?en\b/i, // <link rel="alternate" hreflang="en">
  /<html[^>]*\blang=["']?en\b/i,
  /href=["'][^"']*\/en(?:[-_][a-z]{2})?\/?(?:["'?#])/i, // liens vers /en, /en/, /en-gb/
  /href=["'][^"']*[?&](?:lang|language|locale)=en\b/i,
  /href=["']https?:\/\/en\./i, // sous-domaine en.
  /"locales"\s*:\s*\[[^\]]*"en(?:-[A-Za-z]{2})?"/, // Next.js, i18n déclaré
  /weglot|gtranslate|translatepress|wpml|polylang/i, // extensions de traduction
];

export function htmlHasEnglish(html: string): boolean {
  return SIGNALS.some((re) => re.test(html));
}

async function getHtml(url: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; AlpenticBot)" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

// true : version anglaise trouvée. false : aucun signe. null : site illisible, on ne sait pas.
export async function hasEnglishVersion(site: string, fetchImpl: typeof fetch = fetch): Promise<boolean | null> {
  const home = await getHtml(site, fetchImpl);
  if (home && htmlHasEnglish(home)) return true;
  // Dernier recours : la page /en existe-t-elle vraiment, en anglais ?
  const probe = await getHtml(new URL("/en", site).toString(), fetchImpl);
  if (probe && /<html[^>]*\blang=["']?en\b/i.test(probe)) return true;
  return home === null ? null : false;
}

// Repère une affirmation « pas d'anglais » dans ce que l'IA a écrit
export const NO_ENGLISH_CLAIM = /anglais|english|anglophone|bilingue|(?:qu['’]|uniquement |seulement )en français/i;
