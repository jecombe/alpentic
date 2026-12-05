import type { App } from "../app.ts";
import { rewriteSchema, rewriteSystem } from "../ai/prompts.ts";
import { esc, needEmojis } from "../bot/format.ts";
import { NEED, priority } from "../needs.ts";

const FOLLOWUP_AFTER_DAYS = 7;
const MAX_CARDS = 8;

// Relances : un prospect contacté il y a une semaine, sans réponse, reçoit un brouillon de relance
export async function prepareFollowups(app: App) {
  const due = await app.repo.leads.dueForFollowup(FOLLOWUP_AFTER_DAYS, 5);
  let created = 0;
  for (const { lead, first_subject, first_body } of due) {
    try {
      const { data } = await app.ai({
        system: rewriteSystem,
        model: app.config.WRITING_MODEL,
        prompt: `Premier e-mail envoyé il y a une semaine, resté sans réponse :\nObjet : ${first_subject}\n\n${first_body}\n\nConsigne : écris une relance courte (60 mots maximum), polie, qui rappelle l'idée en une phrase et propose un créneau simple. Objet commençant par « Re: ».`,
        schema: rewriteSchema,
      });
      await app.repo.drafts.create(lead.id, "followup", data.subject, data.body);
      await app.repo.events.log("draft.created", `Relance préparée pour ${lead.name}`, { leadId: lead.id, data: { kind: "followup" } });
      created++;
    } catch (err) {
      await app.repo.events.log("error", `Relance impossible pour ${lead.name} : ${err instanceof Error ? err.message : err}`, { leadId: lead.id });
    }
  }
  return created;
}

export async function sendDigest(app: App) {
  const followups = await prepareFollowups(app);

  const s = await app.repo.stats.lastDay();

  // Brouillons pas encore montrés, les meilleurs d'abord
  const pending = await app.repo.drafts.notShownYet(MAX_CARDS);
  // Bons prospects sans e-mail : à appeler ou à aller voir
  const toCall = await app.repo.leads.toCall(app.config.MIN_SCORE_FOR_DIGEST, 5);

  const needs = await app.repo.stats.needsLastDay();
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

  const lines = [
    "☀️ <b>Bonjour Jérémy</b>",
    `Cette nuit : ${plural(s.found, "trouvé")} · ${plural(s.studied, "étudié")} · ${plural(pending.length, "brouillon")} à valider${followups ? ` (dont ${plural(followups, "relance")})` : ""}`,
  ];
  if (s.sent || s.replies) lines.push(`Hier : ${plural(s.sent, "e-mail envoyé", "e-mails envoyés")} · ${plural(s.replies, "réponse")}`);
  const kept = needs.site + needs.automation + needs.both;
  if (kept) {
    lines.push(
      "",
      `<b>Retenus cette nuit</b>${needs.hot ? ` · 🔥 ${plural(needs.hot, "prioritaire")}` : ""}`,
      [
        needs.site ? `${NEED.site.emoji} ${needs.site} site` : "",
        needs.automation ? `${NEED.automation.emoji} ${needs.automation} automatisation` : "",
        needs.both ? `${NEED.site.emoji}${NEED.automation.emoji} ${needs.both} les deux` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  if (toCall.length) {
    lines.push("", "📞 <b>À appeler ou à aller voir</b> (pas d'e-mail trouvé)");
    for (const l of toCall) {
      const p = priority(l.score);
      lines.push(`${p ? p.emoji : "•"} ${esc(l.name)}, ${esc(l.commune ?? "")} · ${l.score}/100${needEmojis(l.needs)}${l.phone ? ` · ${esc(l.phone)}` : ""}`);
    }
  }
  if (!pending.length && !toCall.length) lines.push("", "Rien à valider ce matin.");
  else if (pending.length) lines.push("", "Les brouillons suivent, du meilleur au moins bon 👇");

  await app.notify.text(lines.join("\n"));
  for (const d of pending) await app.notify.draftCard(d.id);
  await app.repo.events.log("digest", `Résumé du matin envoyé : ${pending.length} brouillons, ${toCall.length} à appeler`, {
    data: { ...s, drafts: pending.length, toCall: toCall.length, followups },
  });
  return { drafts: pending.length, toCall: toCall.length, followups };
}
