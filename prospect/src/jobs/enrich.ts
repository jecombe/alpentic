import type { App, LeadRow } from "../app.ts";
import { nafLabel } from "../naf.ts";
import { researchPrompt, researchSchema, researchSystem, type Research } from "../ai/prompts.ts";
import { hasEnglishVersion, NO_ENGLISH_CLAIM } from "../sources/languages.ts";
import { isLimitError } from "./limit.ts";
import { stripSignature } from "../text.ts";
import { needsFromOffer, normalizeNeeds } from "../needs.ts";

// Étude des prospects : recherche web par Claude, audit, score, brouillon d'e-mail.
// Volontairement limité à quelques prospects par nuit pour ménager l'abonnement.

const DISCARD_BELOW = 35;

export async function pagespeed(url: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  try {
    const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    api.searchParams.set("url", url);
    api.searchParams.set("strategy", "mobile");
    api.searchParams.set("category", "performance");
    const res = await fetchImpl(api, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { lighthouseResult?: { categories?: { performance?: { score?: number } } } };
    const score = data.lighthouseResult?.categories?.performance?.score;
    return typeof score === "number" ? Math.round(score * 100) : null;
  } catch {
    return null;
  }
}

const cleanUrl = (u: string | null) => {
  if (!u) return null;
  try {
    const url = new URL(u.startsWith("http") ? u : `https://${u}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
};
const cleanEmail = (e: string | null) => (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) ? e.trim().toLowerCase() : null);

export type SiteFacts = { speed: number | null; english: boolean | null };

export async function applyResearch(app: App, lead: LeadRow, r: Research, facts: SiteFacts) {
  const { speed, english } = facts;
  const website = cleanUrl(r.website);
  // L'IA a dit « pas d'anglais » mais le site en a une version : on retire le constat faux, et un
  // brouillon construit dessus ne part pas.
  const wrongEnglish = english === true;
  const pitchOnEnglish = wrongEnglish && [r.angle, r.subject, r.body].some((t) => NO_ENGLISH_CLAIM.test(t));
  const email = cleanEmail(r.email);
  const optedOut = email ? await app.repo.optouts.has(email) : false;
  // Introuvable en ligne n'est pas une raison d'écarter : un commerce qui ouvre sans site est
  // souvent la meilleure piste (à aller voir). Seuls un motif explicite ou un score faible écartent.
  const discard = Boolean(r.discard_reason) || r.score < DISCARD_BELOW;
  const withDraft = !discard && !optedOut && !pitchOnEnglish && Boolean(email) && r.score >= app.config.MIN_SCORE_FOR_DIGEST;
  const status = optedOut ? "do_not_contact" : discard ? "discarded" : withDraft ? "draft_ready" : "qualified";

  let observations = r.observations;
  if (wrongEnglish) {
    observations = observations.filter((o) => !NO_ENGLISH_CLAIM.test(o));
    observations.push("Le site a une version anglaise (vérifié)");
  }
  if (speed !== null && speed < 50) observations = [...observations, `Site lent sur mobile (PageSpeed ${speed}/100)`];

  await app.repo.leads.applyResearch(
    lead.id,
    {
      status,
      score: r.score,
      offer: r.offer,
      angle: r.angle,
      website,
      email,
      phone: r.phone,
      audit: { found: r.found, observations, discard_reason: r.discard_reason },
      pagespeed: speed,
      // Ce que l'IA a repéré, complété par l'offre conseillée ; pas de site trouvé = besoin d'un site
      needs: normalizeNeeds([...(r.needs ?? []), ...needsFromOffer(r.offer), ...(r.found && !website ? ["site"] : [])]),
    },
    withDraft ? { subject: r.subject, body: stripSignature(r.body) } : null,
  );

  if (discard) {
    await app.repo.events.log("lead.discarded", `${lead.name} écarté : ${r.discard_reason ?? `score ${r.score}`}`, { leadId: lead.id, data: { score: r.score } });
  } else {
    await app.repo.events.log("lead.researched", `${lead.name} étudié : ${r.score}/100, ${r.offer}`, {
      leadId: lead.id,
      data: { score: r.score, email: Boolean(email), website },
    });
    if (withDraft) await app.repo.events.log("draft.created", `Brouillon prêt pour ${lead.name}`, { leadId: lead.id });
    if (pitchOnEnglish) {
      await app.repo.events.log("lead.researched", `${lead.name} : brouillon écarté, il reprochait l'absence d'anglais alors que le site en a une version`, { leadId: lead.id });
    }
  }
  return status;
}

export async function enrichLeads(app: App, opts: { limit?: number; leadIds?: number[]; fetchImpl?: typeof fetch } = {}) {
  const limit = opts.limit ?? app.config.ENRICH_PER_RUN;
  // Priorité aux mieux notés au tri, puis aux établissements récents (ils ont tout à construire)
  const leads = opts.leadIds?.length ? await app.repo.leads.byIds(opts.leadIds) : await app.repo.leads.toEnrich(limit);

  const stats: { studied: number; drafts: number; discarded: number; failed: number; tokens: number; searches: number; limit?: string } = { studied: 0, drafts: 0, discarded: 0, failed: 0, tokens: 0, searches: 0 };
  for (const lead of leads) {
    try {
      const { data, usage } = await app.ai({
        system: researchSystem,
        model: app.config.RESEARCH_MODEL,
        prompt: researchPrompt({
          ...lead,
          naf_label: nafLabel(lead.naf),
          opened_on: lead.opened_on ? lead.opened_on.toISOString().slice(0, 10) : null,
        }),
        schema: researchSchema,
        tools: ["WebSearch", "WebFetch"],
      });
      stats.tokens += usage.inputTokens + usage.outputTokens;
      stats.searches += usage.webSearches;
      const site = cleanUrl(data.website);
      const [speed, english] = site
        ? await Promise.all([pagespeed(site, opts.fetchImpl), hasEnglishVersion(site, opts.fetchImpl)])
        : [null, null];
      const status = await applyResearch(app, lead, data, { speed, english });
      stats.studied++;
      if (status === "draft_ready") stats.drafts++;
      if (status === "discarded") stats.discarded++;
    } catch (err) {
      stats.failed++;
      const message = err instanceof Error ? err.message : String(err);
      await app.repo.leads.setResearchError(lead.id, message);
      await app.repo.events.log("error", `Recherche impossible pour ${lead.name} : ${message}`, { leadId: lead.id });
      // Abonnement à sa limite : on s'arrête, l'agent se mettra en pause et préviendra
      if (isLimitError(message)) {
        stats.limit = message;
        break;
      }
    }
  }
  return stats;
}
