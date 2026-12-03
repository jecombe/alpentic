import type { App, DraftRow, LeadRow } from "../app.ts";
import { logEvent, one } from "../db/index.ts";
import { rewriteSchema, rewriteSystem } from "../ai/prompts.ts";
import { esc } from "../bot/format.ts";

const FOLLOWUP_AFTER_DAYS = 7;
const MAX_CARDS = 8;

// Relances : un prospect contacté il y a une semaine, sans réponse, reçoit un brouillon de relance
export async function prepareFollowups(app: App) {
  const due = await app.sql<(LeadRow & { first_subject: string; first_body: string })[]>`
    SELECT l.*, d.subject AS first_subject, d.body AS first_body
    FROM leads l
    JOIN drafts d ON d.lead_id = l.id AND d.kind = 'first' AND d.status = 'sent'
    WHERE l.status = 'contacted'
      AND d.sent_at < now() - make_interval(days => ${FOLLOWUP_AFTER_DAYS})
      AND NOT EXISTS (SELECT 1 FROM drafts f WHERE f.lead_id = l.id AND f.kind = 'followup')
    LIMIT 5
  `;
  let created = 0;
  for (const lead of due) {
    try {
      const { data } = await app.ai({
        system: rewriteSystem,
        prompt: `Premier e-mail envoyé il y a une semaine, resté sans réponse :\nObjet : ${lead.first_subject}\n\n${lead.first_body}\n\nConsigne : écris une relance courte (60 mots maximum), polie, qui rappelle l'idée en une phrase et propose un créneau simple. Objet commençant par « Re: ».`,
        schema: rewriteSchema,
      });
      await app.sql`INSERT INTO drafts (lead_id, kind, subject, body) VALUES (${lead.id}, 'followup', ${data.subject}, ${data.body})`;
      await logEvent(app.sql, "draft.created", `Relance préparée pour ${lead.name}`, { leadId: lead.id, data: { kind: "followup" } });
      created++;
    } catch (err) {
      await logEvent(app.sql, "error", `Relance impossible pour ${lead.name} : ${err instanceof Error ? err.message : err}`, { leadId: lead.id });
    }
  }
  return created;
}

export async function sendDigest(app: App) {
  const followups = await prepareFollowups(app);

  const s = one(await app.sql<{ found: number; studied: number; sent: number; replies: number }[]>`
    SELECT
      (SELECT count(*) FROM leads WHERE created_at > now() - interval '1 day')::int AS found,
      (SELECT count(*) FROM leads WHERE researched_at > now() - interval '1 day')::int AS studied,
      (SELECT count(*) FROM drafts WHERE sent_at > now() - interval '1 day')::int AS sent,
      (SELECT count(*) FROM events WHERE kind = 'mail.reply' AND at > now() - interval '1 day')::int AS replies
  `);

  // Brouillons pas encore montrés, les meilleurs d'abord
  const pending = await app.sql<(DraftRow & { score: number | null })[]>`
    SELECT d.*, l.score FROM drafts d JOIN leads l ON l.id = d.lead_id
    WHERE d.status = 'pending' AND d.telegram_message_id IS NULL
    ORDER BY d.kind = 'followup' DESC, l.score DESC NULLS LAST
    LIMIT ${MAX_CARDS}
  `;
  // Bons prospects sans e-mail : à appeler ou à aller voir
  const toCall = await app.sql<LeadRow[]>`
    SELECT * FROM leads
    WHERE status = 'qualified' AND email IS NULL AND score >= ${app.config.MIN_SCORE_FOR_DIGEST}
      AND researched_at > now() - interval '1 day'
    ORDER BY score DESC LIMIT 5
  `;

  const lines = [
    `<b>Bonjour Jérémy.</b> Cette nuit : ${s.found} prospects trouvés, ${s.studied} étudiés, ${pending.length} brouillon${pending.length > 1 ? "s" : ""} à valider${followups ? ` (dont ${followups} relance${followups > 1 ? "s" : ""})` : ""}.`,
  ];
  if (s.sent || s.replies) lines.push(`Hier : ${s.sent} e-mail${s.sent > 1 ? "s" : ""} envoyé${s.sent > 1 ? "s" : ""}, ${s.replies} réponse${s.replies > 1 ? "s" : ""}.`);
  if (toCall.length) {
    lines.push("", "<b>À appeler ou à aller voir</b> (pas d'e-mail trouvé) :");
    for (const l of toCall) lines.push(`• ${esc(l.name)}, ${esc(l.commune ?? "")} : ${l.score}/100${l.phone ? `, ${esc(l.phone)}` : ""}`);
  }
  if (!pending.length && !toCall.length) lines.push("Rien à valider ce matin.");

  await app.notify.text(lines.join("\n"));
  for (const d of pending) await app.notify.draftCard(d.id);
  await logEvent(app.sql, "digest", `Résumé du matin envoyé : ${pending.length} brouillons, ${toCall.length} à appeler`, {
    data: { ...s, drafts: pending.length, toCall: toCall.length, followups },
  });
  return { drafts: pending.length, toCall: toCall.length, followups };
}
