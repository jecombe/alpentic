import nodemailer from "nodemailer";
import type { App, Mailer } from "../app.ts";
import type { Config } from "../config.ts";
import { smtpReady } from "../config.ts";
import { stripSignature } from "../text.ts";

export const OPTOUT_LINE = "Si vous ne souhaitez plus recevoir de message de ma part, répondez simplement « stop ».";

export function composeBody(body: string, signature: string) {
  return `${stripSignature(body)}\n\n${signature.trim()}\n\n${OPTOUT_LINE}`;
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
  const claim = await app.repo.drafts.claimForSending(draftId, app.config.MAIL_DAILY_CAP);
  if ("error" in claim) return { ok: false, reason: claim.error };

  const { draft, lead } = claim;
  try {
    const { messageId } = await app.mailer.send({
      to: lead.email!,
      subject: draft.subject,
      text: composeBody(draft.body, app.config.SIGNATURE),
    });
    await app.repo.drafts.markSent(draftId, messageId);
    await app.repo.leads.setStatus(lead.id, "contacted");
    await app.repo.events.log("mail.sent", `E-mail envoyé à ${lead.name} (${lead.email})`, { leadId: lead.id, data: { draftId, kind: draft.kind } });
    return { ok: true, to: lead.email! };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // On remet le brouillon en attente pour pouvoir réessayer
    await app.repo.drafts.markSendFailed(draftId, message);
    await app.repo.events.log("mail.failed", `Échec d'envoi à ${lead.name} : ${message}`, { leadId: lead.id, data: { draftId } });
    return { ok: false, reason: message };
  }
}
