import nodemailer from "nodemailer";
import type { App, DraftRow, LeadRow, Mailer } from "../app.ts";
import type { Config } from "../config.ts";
import { smtpReady } from "../config.ts";
import { logEvent, one } from "../db/index.ts";

export const OPTOUT_LINE = "Si vous ne souhaitez plus recevoir de message de ma part, répondez simplement « stop ».";

export function composeBody(body: string, signature: string) {
  return `${body.trim()}\n\n${signature.trim()}\n\n${OPTOUT_LINE}`;
}

export function smtpMailer(config: Config): Mailer {
  if (!smtpReady(config)) {
    return {
      ready: false,
      send: async () => {
        throw new Error("SMTP non configuré : renseigne SMTP_HOST, SMTP_USER et SMTP_PASS");
      },
    };
  }
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
  });
  return {
    ready: true,
    async send({ to, subject, text }) {
      const info = await transport.sendMail({ from: config.MAIL_FROM, to, subject, text });
      return { messageId: info.messageId };
    },
  };
}

export type SendResult =
  | { ok: true; to: string }
  | { ok: false; reason: string };

// Seul chemin d'envoi : appelé quand Jérémy valide un brouillon dans Telegram.
export async function sendApprovedDraft(app: App, draftId: number): Promise<SendResult> {
  // Verrou sur la ligne : deux appuis rapides sur « Envoyer » ne partent qu'une fois
  const claim = await app.sql.begin(async (tx) => {
    const [draft] = await tx<DraftRow[]>`SELECT * FROM drafts WHERE id = ${draftId} FOR UPDATE`;
    if (!draft) return { error: "Brouillon introuvable" } as const;
    if (draft.status !== "pending") return { error: `Ce brouillon est déjà ${draft.status === "sent" ? "envoyé" : "traité"}` } as const;
    const [lead] = await tx<LeadRow[]>`SELECT * FROM leads WHERE id = ${draft.lead_id}`;
    if (!lead?.email) return { error: "Pas d'adresse e-mail pour ce prospect" } as const;
    if (lead.status === "do_not_contact" || (await tx`SELECT 1 FROM optouts WHERE email = ${lead.email}`).length) {
      return { error: "Ce contact a demandé à ne plus recevoir de messages" } as const;
    }
    const { n } = one(await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM drafts WHERE status = 'sent' AND sent_at > date_trunc('day', now())
    `);
    if (n >= app.config.MAIL_DAILY_CAP) return { error: `Limite de ${app.config.MAIL_DAILY_CAP} envois par jour atteinte, réessaie demain` } as const;
    await tx`UPDATE drafts SET status = 'approved', decided_at = now() WHERE id = ${draftId}`;
    return { draft, lead } as const;
  });
  if ("error" in claim) return { ok: false, reason: claim.error ?? "Envoi impossible" };

  const { draft, lead } = claim;
  try {
    const { messageId } = await app.mailer.send({
      to: lead.email!,
      subject: draft.subject,
      text: composeBody(draft.body, app.config.SIGNATURE),
    });
    await app.sql`UPDATE drafts SET status = 'sent', sent_at = now(), smtp_message_id = ${messageId} WHERE id = ${draftId}`;
    await app.sql`UPDATE leads SET status = 'contacted', updated_at = now() WHERE id = ${lead.id}`;
    await logEvent(app.sql, "mail.sent", `E-mail envoyé à ${lead.name} (${lead.email})`, { leadId: lead.id, data: { draftId, kind: draft.kind } });
    return { ok: true, to: lead.email! };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // On remet le brouillon en attente pour pouvoir réessayer
    await app.sql`UPDATE drafts SET status = 'pending', error = ${message} WHERE id = ${draftId}`;
    await logEvent(app.sql, "mail.failed", `Échec d'envoi à ${lead.name} : ${message}`, { leadId: lead.id, data: { draftId } });
    return { ok: false, reason: message };
  }
}
