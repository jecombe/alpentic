import type { DraftRow, LeadRow } from "../app.ts";
import { nafLabel } from "../naf.ts";
import { STAGE, stageLabel } from "../sales/domain.ts";
import type { SalesStage } from "../db/schema.ts";

// Mise en forme des messages Telegram (mode HTML : seuls <b>, <i>, <a>, <code>… sont permis)

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const LIMIT = 3900; // Telegram coupe à 4096 caractères

export function draftCard(lead: LeadRow, draft: DraftRow, opts: { dashboardUrl?: string; assignee?: string | null } = {}) {
  const obs = lead.audit.observations ?? [];
  const head = [
    `${draft.kind === "followup" ? "🔁 <b>Relance</b> · " : ""}<b>${esc(lead.name)}</b>, ${esc(lead.commune ?? "")}`,
    `${esc(nafLabel(lead.naf))} · ${lead.score ?? "?"}/100`,
    lead.offer ? `Offre : ${esc(lead.offer)}` : "",
    lead.angle ? `<i>${esc(lead.angle)}</i>` : "",
    obs.length ? obs.slice(0, 4).map((o) => `• ${esc(o)}`).join("\n") : "",
    lead.website ? `Site : ${esc(lead.website)}${lead.pagespeed !== null ? ` (vitesse mobile ${lead.pagespeed}/100)` : ""}` : "Pas de site trouvé",
    opts.assignee ? `🙋 Suivi par <b>${esc(opts.assignee)}</b> · ${esc(stageLabel(lead.stage))}` : "",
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

// Les meilleurs prospects (/top) : une ligne de titre, puis l'offre, le contact et l'argument
export function topList(leads: LeadRow[], opts: { dashboardUrl?: string } = {}) {
  if (!leads.length) return "Aucun prospect intéressant pour l'instant. Lance /etudier pour en étudier.";
  const blocks = leads.map((l, i) => {
    const name = opts.dashboardUrl ? `<a href="${opts.dashboardUrl}/prospects/${l.id}">${esc(l.name)}</a>` : esc(l.name);
    const contact = [l.email ? `✉️ ${esc(l.email)}` : "", l.phone ? `📞 ${esc(l.phone)}` : ""].filter(Boolean).join(" · ") || "pas de contact trouvé";
    const status = l.status === "draft_ready" ? " · brouillon prêt" : "";
    const angle = l.angle ? `\n<i>${esc(l.angle.length > 160 ? `${l.angle.slice(0, 157)}…` : l.angle)}</i>` : "";
    return `${i + 1}. <b>${name}</b> · ${l.score ?? "?"}/100${status}\n${esc(nafLabel(l.naf))}, ${esc(l.commune ?? "")}\n${l.offer ? `${esc(l.offer)}\n` : ""}${contact}${angle}`;
  });
  // Telegram coupe à 4096 caractères : on s'arrête avant
  let text = `<b>Meilleurs prospects</b>\n`;
  for (const b of blocks) {
    if (text.length + b.length + 2 > LIMIT) break;
    text += `\n${b}\n`;
  }
  return text;
}

const fmtDay = (d: Date | null) => (d ? new Date(d).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" }) : "");
const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

// Fiche d'un prospect pour un commercial : contact, étape, argument, dernières notes
export function leadCard(
  lead: LeadRow,
  opts: { assignee?: string | null; notes?: { at: Date; message: string; seller_name: string | null }[]; pendingDrafts?: number; dashboardUrl?: string } = {},
) {
  const obs = lead.audit.observations ?? [];
  const contact = [
    lead.phone ? `📞 ${esc(lead.phone)}` : "",
    lead.email ? `✉️ ${esc(lead.email)}` : "",
    lead.website ? `🌐 ${esc(lead.website)}` : "",
  ].filter(Boolean);
  const lines = [
    `<b>${esc(lead.name)}</b>, ${esc(lead.commune ?? "")} · n° ${lead.id}`,
    `${esc(nafLabel(lead.naf))} · ${lead.score ?? "?"}/100`,
    lead.stage
      ? `Étape : <b>${esc(stageLabel(lead.stage))}</b>${lead.stage_at ? ` depuis le ${fmtDay(lead.stage_at)}` : ""}${opts.assignee ? ` · ${esc(opts.assignee)}` : ""}`
      : "🟢 Libre, à prendre",
    "",
    contact.length ? contact.join("\n") : "Pas de contact trouvé",
    lead.address ? `📍 ${esc(lead.address)}` : "",
    "",
    lead.offer ? `Offre : ${esc(lead.offer)}` : "",
    lead.angle ? `<i>${esc(lead.angle)}</i>` : "",
    obs.length ? obs.slice(0, 4).map((o) => `• ${esc(o)}`).join("\n") : "",
    opts.pendingDrafts ? `✉️ ${opts.pendingDrafts} e-mail${opts.pendingDrafts > 1 ? "s" : ""} préparé${opts.pendingDrafts > 1 ? "s" : ""}` : "",
  ];
  if (opts.notes?.length) {
    lines.push("", "<b>Notes</b>");
    for (const n of opts.notes) lines.push(`— ${fmtDay(n.at)}${n.seller_name ? `, ${esc(n.seller_name)}` : ""} : ${esc(clip(n.message, 300))}`);
  }
  if (opts.dashboardUrl) lines.push("", `<a href="${opts.dashboardUrl}/prospects/${lead.id}">Ouvrir sur le site</a>`);
  const text = lines.filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n").trim();
  return text.length > LIMIT ? `${text.slice(0, LIMIT)}…` : text;
}

// /mes : le portefeuille, groupé par étape
export function portfolioList(leads: LeadRow[], opts: { withClosed?: boolean } = {}) {
  if (!leads.length) return opts.withClosed ? "Aucun prospect pour l'instant. /dispo pour en prendre." : "Aucun prospect en cours. /dispo pour en prendre, /mes tout pour revoir les clos.";
  const groups = new Map<SalesStage | null, LeadRow[]>();
  for (const l of leads) groups.set(l.stage, [...(groups.get(l.stage) ?? []), l]);
  let text = `<b>Tes prospects</b> (${leads.length})\n`;
  for (const [stage, rows] of groups) {
    const block = `\n<b>${stage ? `${STAGE[stage].emoji} ${STAGE[stage].label}` : "Sans étape"}</b>\n${rows
      .map((l) => `• ${esc(l.name)}, ${esc(l.commune ?? "")}${l.phone ? ` · ${esc(l.phone)}` : ""}`)
      .join("\n")}\n`;
    if (text.length + block.length > LIMIT) {
      text += "\n…";
      break;
    }
    text += block;
  }
  return `${text}\nTouche un prospect pour ouvrir sa fiche.`;
}

// /dispo : les prospects libres, les mieux notés d'abord
export function availableList(leads: LeadRow[]) {
  if (!leads.length) return "Aucun prospect libre pour l'instant. Les nouveaux arrivent chaque matin.";
  let text = "<b>Prospects libres</b>, les meilleurs d'abord\n";
  for (const l of leads) {
    const contact = [l.phone ? "📞" : "", l.email ? "✉️" : ""].filter(Boolean).join(" ") || "pas de contact";
    const block = `\n<b>${esc(l.name)}</b>, ${esc(l.commune ?? "")} · ${l.score ?? "?"}/100\n${esc(nafLabel(l.naf))} · ${contact}${l.offer ? `\n${esc(clip(l.offer, 80))}` : ""}\n`;
    if (text.length + block.length > LIMIT) break;
    text += block;
  }
  return `${text}\nTouche 🙋 pour le prendre, il passe dans ton portefeuille.`;
}
