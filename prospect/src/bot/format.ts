import type { DraftRow, LeadRow } from "../app.ts";
import { nafLabel } from "../naf.ts";

// Mise en forme des messages Telegram (mode HTML : seuls <b>, <i>, <a>, <code>… sont permis)

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const LIMIT = 3900; // Telegram coupe à 4096 caractères

export function draftCard(lead: LeadRow, draft: DraftRow, opts: { dashboardUrl?: string } = {}) {
  const obs = lead.audit.observations ?? [];
  const head = [
    `${draft.kind === "followup" ? "🔁 <b>Relance</b> · " : ""}<b>${esc(lead.name)}</b>, ${esc(lead.commune ?? "")}`,
    `${esc(nafLabel(lead.naf))} · ${lead.score ?? "?"}/100`,
    lead.offer ? `Offre : ${esc(lead.offer)}` : "",
    lead.angle ? `<i>${esc(lead.angle)}</i>` : "",
    obs.length ? obs.slice(0, 4).map((o) => `• ${esc(o)}`).join("\n") : "",
    lead.website ? `Site : ${esc(lead.website)}${lead.pagespeed !== null ? ` (vitesse mobile ${lead.pagespeed}/100)` : ""}` : "Pas de site trouvé",
  ].filter(Boolean);
  const mail = [`<b>À :</b> ${esc(lead.email ?? "?")}`, `<b>Objet :</b> ${esc(draft.subject)}`, "", esc(draft.body)];
  let text = `${head.join("\n")}\n\n${mail.join("\n")}`;
  if (opts.dashboardUrl) text += `\n\n<a href="${opts.dashboardUrl}/prospects/${lead.id}">Fiche complète</a>`;
  return text.length > LIMIT ? `${text.slice(0, LIMIT)}…` : text;
}

export function draftStatusLine(draft: Pick<DraftRow, "status">, extra = "") {
  const label: Record<DraftRow["status"], string> = {
    pending: "",
    approved: "⏳ Envoi en cours…",
    sent: "✅ Envoyé",
    rejected: "⏭ Ignoré",
    failed: "⚠️ Échec",
  };
  return [label[draft.status], extra].filter(Boolean).join(" ");
}

export function opportunityCard(o: { title: string; buyer: string | null; url: string | null; deadline: Date | null; summary: string | null; relevance: number | null; source: string }) {
  return [
    `📣 <b>${o.source === "boamp" ? "Appel d'offres" : "Mission repérée"}</b> · pertinence ${o.relevance ?? "?"}/100`,
    `<b>${esc(o.title)}</b>`,
    o.buyer ? `Acheteur : ${esc(o.buyer)}` : "",
    o.deadline ? `Réponse avant le ${o.deadline.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}` : "",
    o.summary ? `<i>${esc(o.summary)}</i>` : "",
    o.url ? `<a href="${esc(o.url)}">Voir l'annonce</a>` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
