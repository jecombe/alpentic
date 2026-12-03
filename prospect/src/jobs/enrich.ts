import type { App, LeadRow } from "../app.ts";
import { logEvent } from "../db/index.ts";
import { nafLabel } from "../naf.ts";
import { researchPrompt, researchSchema, researchSystem, type Research } from "../ai/prompts.ts";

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

export async function applyResearch(app: App, lead: LeadRow, r: Research, speed: number | null) {
  const website = cleanUrl(r.website);
  const email = cleanEmail(r.email);
  const optedOut = email ? (await app.sql`SELECT 1 FROM optouts WHERE email = ${email}`).length > 0 : false;
  // Introuvable en ligne n'est pas une raison d'écarter : un commerce qui ouvre sans site est
  // souvent la meilleure piste (à aller voir). Seuls un motif explicite ou un score faible écartent.
  const discard = Boolean(r.discard_reason) || r.score < DISCARD_BELOW;
  const withDraft = !discard && !optedOut && Boolean(email) && r.score >= app.config.MIN_SCORE_FOR_DIGEST;
  const status = optedOut ? "do_not_contact" : discard ? "discarded" : withDraft ? "draft_ready" : "qualified";

  const observations = speed !== null && speed < 50 ? [...r.observations, `Site lent sur mobile (PageSpeed ${speed}/100)`] : r.observations;

  await app.sql.begin(async (tx) => {
    await tx`
      UPDATE leads SET
        status = ${status}, score = ${r.score}, offer = ${r.offer}, angle = ${r.angle},
        website = ${website}, email = ${email}, phone = ${r.phone},
        audit = ${tx.json({ found: r.found, observations, discard_reason: r.discard_reason })},
        pagespeed = ${speed}, research_error = NULL, researched_at = now(), updated_at = now()
      WHERE id = ${lead.id}
    `;
    if (withDraft) {
      await tx`INSERT INTO drafts (lead_id, kind, subject, body) VALUES (${lead.id}, 'first', ${r.subject}, ${r.body})`;
    }
  });

  if (discard) {
    await logEvent(app.sql, "lead.discarded", `${lead.name} écarté : ${r.discard_reason ?? `score ${r.score}`}`, { leadId: lead.id, data: { score: r.score } });
  } else {
    await logEvent(app.sql, "lead.researched", `${lead.name} étudié : ${r.score}/100, ${r.offer}`, {
      leadId: lead.id,
      data: { score: r.score, email: Boolean(email), website },
    });
    if (withDraft) await logEvent(app.sql, "draft.created", `Brouillon prêt pour ${lead.name}`, { leadId: lead.id });
  }
  return status;
}

export async function enrichLeads(app: App, opts: { limit?: number; leadIds?: number[]; fetchImpl?: typeof fetch } = {}) {
  const limit = opts.limit ?? app.config.ENRICH_PER_RUN;
  // Priorité aux mieux notés au tri, puis aux établissements récents (ils ont tout à construire)
  const leads = opts.leadIds?.length
    ? await app.sql<LeadRow[]>`SELECT * FROM leads WHERE id IN ${app.sql(opts.leadIds)}`
    : await app.sql<LeadRow[]>`
        SELECT * FROM leads WHERE status = 'new' AND research_error IS NULL
        ORDER BY triaged_at IS NULL, triage DESC NULLS LAST, opened_on DESC NULLS LAST, created_at
        LIMIT ${limit}
      `;

  const stats = { studied: 0, drafts: 0, discarded: 0, failed: 0, tokens: 0, searches: 0 };
  for (const lead of leads) {
    try {
      const { data, usage } = await app.ai({
        system: researchSystem,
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
      const speed = site ? await pagespeed(site, opts.fetchImpl) : null;
      const status = await applyResearch(app, lead, data, speed);
      stats.studied++;
      if (status === "draft_ready") stats.drafts++;
      if (status === "discarded") stats.discarded++;
    } catch (err) {
      stats.failed++;
      const message = err instanceof Error ? err.message : String(err);
      await app.sql`UPDATE leads SET research_error = ${message}, updated_at = now() WHERE id = ${lead.id}`;
      await logEvent(app.sql, "error", `Recherche impossible pour ${lead.name} : ${message}`, { leadId: lead.id });
      // Abonnement à sa limite : inutile d'insister cette nuit
      if (/limit|quota|rate/i.test(message)) break;
    }
  }
  return stats;
}
