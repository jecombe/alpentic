import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { App, LeadRow } from "../app.ts";
import { imapReady } from "../config.ts";
import { getSetting, logEvent, setSetting } from "../db/index.ts";
import { alertsSchema, alertsSystem, replySchema, replySystem } from "../ai/prompts.ts";
import { esc } from "../bot/format.ts";

// Lecture de la boîte : réponses des prospects (INBOX) et alertes des plateformes freelance
// (un dossier où tu ranges les e-mails de Codeur.com, Malt, etc. avec une règle de tri).

export type IncomingMail = { uid: number; from: string; subject: string; text: string };

export async function handleReply(app: App, mail: IncomingMail) {
  const [lead] = await app.sql<LeadRow[]>`SELECT * FROM leads WHERE lower(email) = lower(${mail.from}) LIMIT 1`;
  if (!lead) return false;
  const { data } = await app.ai({
    system: replySystem,
    prompt: `Objet : ${mail.subject}\n\n${mail.text.slice(0, 4000)}`,
    schema: replySchema,
  });
  if (data.category === "auto_reply") return true;
  if (data.category === "optout") {
    await app.sql`INSERT INTO optouts (email, reason) VALUES (${mail.from.toLowerCase()}, 'réponse stop') ON CONFLICT DO NOTHING`;
    await app.sql`UPDATE leads SET status = 'do_not_contact', updated_at = now() WHERE id = ${lead.id}`;
    await app.sql`UPDATE drafts SET status = 'rejected', decided_at = now() WHERE lead_id = ${lead.id} AND status = 'pending'`;
    await logEvent(app.sql, "optout", `${lead.name} ne souhaite plus être contacté`, { leadId: lead.id });
    await app.notify.text(`🔕 <b>${esc(lead.name)}</b> a demandé à ne plus être contacté. C'est noté, plus aucun envoi.`);
    return true;
  }
  await app.sql`UPDATE leads SET status = 'replied', updated_at = now() WHERE id = ${lead.id}`;
  await app.sql`UPDATE drafts SET status = 'rejected', decided_at = now() WHERE lead_id = ${lead.id} AND status = 'pending' AND kind = 'followup'`;
  await logEvent(app.sql, "mail.reply", `Réponse de ${lead.name} : ${data.summary}`, { leadId: lead.id, data: { category: data.category } });
  const icon = data.category === "interested" ? "🔥" : data.category === "not_interested" ? "🙅" : "💬";
  await app.notify.text(`${icon} <b>Réponse de ${esc(lead.name)}</b>\n${esc(data.summary)}\n\n<i>Réponds-lui depuis ta boîte mail.</i>`);
  return true;
}

export async function handleAlert(app: App, mail: IncomingMail) {
  const { data } = await app.ai({
    system: alertsSystem,
    prompt: `Expéditeur : ${mail.from}\nObjet : ${mail.subject}\n\n${mail.text.slice(0, 8000)}`,
    schema: alertsSchema,
  });
  let notified = 0;
  for (const item of data.items) {
    const externalId = item.url ?? `${mail.uid}:${item.title}`;
    const [row] = await app.sql<{ id: number }[]>`
      INSERT INTO opportunities (source, external_id, title, url, relevance, summary, raw)
      VALUES ('plateforme', ${externalId}, ${item.title}, ${item.url}, ${item.relevance}, ${item.summary}, ${app.sql.json({ from: mail.from, subject: mail.subject })})
      ON CONFLICT (source, external_id) DO NOTHING RETURNING id
    `;
    if (!row) continue;
    await logEvent(app.sql, "opportunity.new", `Mission repérée : ${item.title}`, { opportunityId: row.id, data: { relevance: item.relevance } });
    if (item.relevance >= 60) {
      await app.notify.opportunity(row.id);
      await app.sql`UPDATE opportunities SET status = 'notified' WHERE id = ${row.id}`;
      notified++;
    }
  }
  return notified;
}

async function readFolder(client: ImapFlow, folder: string, sinceUid: number) {
  const out: IncomingMail[] = [];
  const lock = await client.getMailboxLock(folder);
  try {
    for await (const msg of client.fetch(`${sinceUid + 1}:*`, { uid: true, envelope: true, source: true }, { uid: true })) {
      if (msg.uid <= sinceUid || !msg.source) continue;
      const parsed = await simpleParser(msg.source);
      const from = msg.envelope?.from?.[0]?.address ?? "";
      // On garde le texte de la réponse, sans l'historique cité en dessous
      const text = (parsed.text ?? "").split(/\n(?:Le .{5,80} a écrit|On .{5,80} wrote)/)[0] ?? "";
      out.push({ uid: msg.uid, from, subject: msg.envelope?.subject ?? parsed.subject ?? "", text });
    }
  } finally {
    lock.release();
  }
  return out;
}

export async function checkInbox(app: App) {
  if (!imapReady(app.config)) return { skipped: true };
  const client = new ImapFlow({
    host: app.config.IMAP_HOST!,
    port: app.config.IMAP_PORT,
    secure: true,
    auth: { user: app.config.IMAP_USER!, pass: app.config.IMAP_PASS! },
    logger: false,
  });
  await client.connect();
  const stats = { replies: 0, alerts: 0 };
  try {
    for (const [folder, key, handler] of [
      ["INBOX", "imap.inbox.uid", handleReply],
      [app.config.IMAP_ALERTS_FOLDER, "imap.alerts.uid", handleAlert],
    ] as const) {
      const exists = (await client.list()).some((b) => b.path === folder);
      if (!exists) continue;
      const since = await getSetting<number | null>(app.sql, key, null);
      // Premier passage : on part de maintenant, sans relire tout l'historique
      if (since === null) {
        const status = await client.status(folder, { uidNext: true });
        await setSetting(app.sql, key, ((status && status.uidNext) || 1) - 1);
        continue;
      }
      const mails = await readFolder(client, folder, since);
      let last = since;
      for (const m of mails) {
        try {
          const r = await handler(app, m);
          if (folder === "INBOX" && r) stats.replies++;
          if (folder !== "INBOX") stats.alerts += Number(r);
        } catch (err) {
          await logEvent(app.sql, "error", `Lecture d'un e-mail impossible (${m.subject}) : ${err instanceof Error ? err.message : err}`);
        }
        last = Math.max(last, m.uid);
      }
      await setSetting(app.sql, key, last);
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return stats;
}
