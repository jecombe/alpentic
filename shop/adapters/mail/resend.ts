import type { Mail, Mailer } from "../../ports/index.ts";

// Envoi par l'API Resend (déjà utilisée par le formulaire de devis)
export function resendMailer(apiKey: string, from: string): Mailer {
  return {
    async send(m: Mail) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, reply_to: m.replyTo }),
      });
      if (!res.ok) throw new Error(`Resend ${res.status} : ${await res.text().catch(() => "")}`);
    },
  };
}

// En développement, sans clé : les e-mails s'affichent dans le terminal (liens de vérification compris)
export const consoleMailer: Mailer = {
  async send(m) {
    console.info(`\n✉️  ${m.to} · ${m.subject}\n${m.text}\n`);
  },
};
