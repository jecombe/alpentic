import type { DraftRow, LeadRow } from "../app.ts";
import { nafLabel } from "../naf.ts";
import { STAGE, stageLabel } from "../sales/domain.ts";
import type { SalesStage } from "../db/schema.ts";
import { badgeLine, needsLabel, NEED, normalizeNeeds, priority } from "../needs.ts";

// Mise en forme des messages Telegram (mode HTML : seuls <b>, <i>, <a>, <code>… sont permis)

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const LIMIT = 3900; // Telegram coupe à 4096 caractères

// Les lignes vides en double disparaissent : un bloc absent ne laisse pas de trou
const join = (lines: string[]) => lines.filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n").trim();
const cap = (text: string) => (text.length > LIMIT ? `${text.slice(0, LIMIT)}…` : text);
const site = (lead: LeadRow) =>
  lead.website ? `🌐 ${esc(lead.website)}${lead.pagespeed !== null ? ` · mobile ${lead.pagespeed}/100` : ""}` : "🌐 Pas de site trouvé";

// Carte d'un brouillon : d'abord pourquoi ce prospect (badges, argument, constats), puis l'e-mail
export function draftCard(lead: LeadRow, draft: DraftRow, opts: { dashboardUrl?: string; assignee?: string | null } = {}) {
  const obs = lead.audit.observations ?? [];
  const badges = badgeLine(lead);
  const text = join([
    draft.kind === "followup" ? "🔁 <b>Relance</b>" : "",
    badges,
    `<b>${esc(lead.name)}</b> · ${lead.score ?? "?"}/100`,
    `${esc(nafLabel(lead.naf))}, ${esc(lead.commune ?? "")}`,
    "",
    lead.angle ? `💡 <i>${esc(lead.angle)}</i>` : "",
    "",
    obs.length ? `<b>Ce qu'on a vu</b>\n${obs.slice(0, 4).map((o) => `• ${esc(o)}`).join("\n")}` : "",
    "",
    lead.offer ? `<b>Offre</b> : ${esc(lead.offer)}` : "",
    [site(lead), lead.phone ? `📞 ${esc(lead.phone)}` : ""].filter(Boolean).join("\n"),
    opts.assignee ? `🙋 Suivi par <b>${esc(opts.assignee)}</b> · ${esc(stageLabel(lead.stage))}` : "",
    "",
    "━━━━━━━━━━━━",
    `✉️ <b>E-mail prêt</b> → ${esc(lead.email ?? "?")}`,
    `<b>Objet :</b> ${esc(draft.subject)}`,
    "",
    esc(draft.body),
    "",
    opts.dashboardUrl ? `<a href="${opts.dashboardUrl}/prospects/${lead.id}">Fiche complète</a>` : "",
  ]);
  return cap(text);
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
    const status = l.status === "draft_ready" ? " · ✉️ brouillon prêt" : "";
    const angle = l.angle ? `\n💡 <i>${esc(l.angle.length > 160 ? `${l.angle.slice(0, 157)}…` : l.angle)}</i>` : "";
    const badges = badgeLine(l);
    return `${i + 1}. <b>${name}</b> · ${l.score ?? "?"}/100${status}\n${badges ? `${badges}\n` : ""}${esc(nafLabel(l.naf))}, ${esc(l.commune ?? "")}\n${l.offer ? `${esc(l.offer)}\n` : ""}${contact}${angle}`;
  });
  // Telegram coupe à 4096 caractères : on s'arrête avant
  let text = `<b>Meilleurs prospects</b>\n`;
  for (const b of blocks) {
    if (text.length + b.length + 2 > LIMIT) break;
    text += `\n${b}\n`;
  }
  return text;
}

// « 🌐⚙️ » en fin de ligne, pour les listes courtes
export const needEmojis = (needs: readonly string[]) => {
  const n = normalizeNeeds(needs);
  return n.length ? ` ${n.map((x) => NEED[x].emoji).join("")}` : "";
};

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
  const badges = badgeLine(lead);
  const lines = [
    badges,
    `<b>${esc(lead.name)}</b>, ${esc(lead.commune ?? "")} · n° ${lead.id}`,
    `${esc(nafLabel(lead.naf))} · ${lead.score ?? "?"}/100`,
    lead.stage
      ? `Étape : <b>${esc(stageLabel(lead.stage))}</b>${lead.stage_at ? ` depuis le ${fmtDay(lead.stage_at)}` : ""}${opts.assignee ? ` · ${esc(opts.assignee)}` : ""}`
      : "🟢 Libre, à prendre",
    "",
    contact.length ? contact.join("\n") : "Pas de contact trouvé",
    lead.address ? `📍 ${esc(lead.address)}` : "",
    "",
    lead.angle ? `💡 <i>${esc(lead.angle)}</i>` : "",
    lead.offer ? `<b>Offre</b> : ${esc(lead.offer)}` : "",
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
      .map((l) => `• ${esc(l.name)}, ${esc(l.commune ?? "")}${needEmojis(l.needs)}${l.phone ? ` · ${esc(l.phone)}` : ""}`)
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
    const p = priority(l.score);
    const needs = needsLabel(l.needs);
    const block = `\n${p ? `${p.emoji} ` : ""}<b>${esc(l.name)}</b>, ${esc(l.commune ?? "")} · ${l.score ?? "?"}/100\n${esc(nafLabel(l.naf))} · ${contact}${needs ? `\n${needs}` : ""}${l.offer ? `\n${esc(clip(l.offer, 80))}` : ""}\n`;
    if (text.length + block.length > LIMIT) break;
    text += block;
  }
  return `${text}\nTouche 🙋 pour le prendre, il passe dans ton portefeuille.`;
}
