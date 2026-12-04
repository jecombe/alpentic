// Contenu des e-mails envoyés par l'espace client. Texte brut : lisible partout, jamais en spam pour du HTML cassé.
import { formatEur } from "../domain/money.ts";
import type { Order } from "../domain/order.ts";
import type { Locale } from "../domain/user.ts";
import type { Mail } from "../ports/index.ts";

const SIGN = { fr: "\n\nJérémy, Alpentic\nhttps://alpentic.com", en: "\n\nJérémy, Alpentic\nhttps://alpentic.com" };

export function verifyEmailMail(to: string, name: string, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: "Confirm your email address", text: `Hello ${name},\n\nPlease confirm your email address for your Alpentic account:\n${link}\n\nThis link is valid for 3 days.${SIGN.en}` }
    : { to, subject: "Confirmez votre adresse e-mail", text: `Bonjour ${name},\n\nConfirmez l'adresse e-mail de votre compte Alpentic :\n${link}\n\nCe lien est valable 3 jours.${SIGN.fr}` };
}

export function resetPasswordMail(to: string, name: string, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: "Reset your password", text: `Hello ${name},\n\nTo choose a new password, open this link (valid for 1 hour):\n${link}\n\nIf you didn't ask for this, ignore this email: your password stays the same.${SIGN.en}` }
    : { to, subject: "Nouveau mot de passe", text: `Bonjour ${name},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable 1 heure) :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.${SIGN.fr}` };
}

const pname = (o: Order) => o.projectName;

export function quoteReadyMail(to: string, name: string, o: Order, total: number, deposit: number, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Your quote is ready · ${o.number}`, text: `Hello ${name},\n\nThe price for "${pname(o)}" is set: ${formatEur(total, "en")} incl. tax.\nTo start, pay the ${o.depositPct}% deposit (${formatEur(deposit, "en")}) from your account:\n${link}${SIGN.en}` }
    : { to, subject: `Votre devis est prêt · ${o.number}`, text: `Bonjour ${name},\n\nLe prix de « ${pname(o)} » est fixé : ${formatEur(total)} TTC.\nPour démarrer, réglez l'acompte de ${o.depositPct} % (${formatEur(deposit)}) depuis votre espace :\n${link}${SIGN.fr}` };
}

// isSite : un site a un aperçu en ligne ; une automatisation non
export function depositPaidMail(to: string, name: string, o: Order, link: string, l: Locale, isSite = true): Mail {
  return l === "en"
    ? { to, subject: `Deposit received · ${o.number}`, text: `Hello ${name},\n\nThank you, your deposit for "${pname(o)}" is received. Work begins: you can follow progress from your account${isSite ? `, and your preview will be at https://${o.previewHost}` : ""}.\n${link}${SIGN.en}` }
    : { to, subject: `Acompte reçu · ${o.number}`, text: `Bonjour ${name},\n\nMerci, l'acompte pour « ${pname(o)} » est bien reçu. Le travail commence : vous suivez l'avancement depuis votre espace${isSite ? `, et votre aperçu sera en ligne sur https://${o.previewHost}` : ""}.\n${link}${SIGN.fr}` };
}

// Une étape de l'échéancier est livrée : le client la vérifie, puis la règle pour valider
export function milestoneReadyMail(to: string, name: string, o: Order, label: string, amount: number, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Stage delivered: ${label} · ${o.number}`, text: `Hello ${name},\n\nThe stage "${label}" of "${pname(o)}" is delivered. Check that everything works as agreed; if anything is off, tell me from your account.\nOnce you're happy, approve it by paying this stage (${formatEur(amount, "en")}) from your account. I start the next stage as soon as it's paid.\n${link}${SIGN.en}` }
    : { to, subject: `Étape livrée : ${label} · ${o.number}`, text: `Bonjour ${name},\n\nL'étape « ${label} » de « ${pname(o)} » est livrée. Vérifiez que tout fonctionne comme prévu ; si quelque chose ne va pas, dites-le-moi depuis votre espace.\nQuand tout vous convient, validez-la en réglant cette étape (${formatEur(amount)}) depuis votre espace. Je démarre l'étape suivante dès réception.\n${link}${SIGN.fr}` };
}

export function milestonePaidMail(to: string, name: string, o: Order, label: string, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Stage approved: ${label} · ${o.number}`, text: `Hello ${name},\n\nThank you, the stage "${label}" is paid and approved. I'm moving on to the next one: you can follow progress from your account.\n${link}${SIGN.en}` }
    : { to, subject: `Étape validée : ${label} · ${o.number}`, text: `Bonjour ${name},\n\nMerci, l'étape « ${label} » est réglée et validée. Je passe à la suivante : vous suivez l'avancement depuis votre espace.\n${link}${SIGN.fr}` };
}

export function projectCompletedMail(to: string, name: string, o: Order, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Project complete · ${o.number}`, text: `Hello ${name},\n\nThank you, "${pname(o)}" is fully delivered and paid. The 30-day guarantee starts today. Your invoices are in your account.\n${link}${SIGN.en}` }
    : { to, subject: `Projet terminé · ${o.number}`, text: `Bonjour ${name},\n\nMerci, « ${pname(o)} » est entièrement livré et réglé. La garantie de 30 jours commence aujourd'hui. Vos factures sont dans votre espace.\n${link}${SIGN.fr}` };
}

export function deliveredMail(to: string, name: string, o: Order, balance: number, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Your website is ready · ${o.number}`, text: `Hello ${name},\n\n"${pname(o)}" is finished and running here:\n${o.previewUrl}\n\nTest it on your phone and computer. Once you're happy, pay the balance (${formatEur(balance, "en")}) from your account and the website goes live on its final address.\n${link}${SIGN.en}` }
    : { to, subject: `Votre site est prêt · ${o.number}`, text: `Bonjour ${name},\n\n« ${pname(o)} » est terminé et fonctionne ici :\n${o.previewUrl}\n\nTestez-le sur votre téléphone et votre ordinateur. Quand tout vous convient, réglez le solde (${formatEur(balance)}) depuis votre espace : le site passe alors en ligne sur son adresse définitive.\n${link}${SIGN.fr}` };
}

export function completedMail(to: string, name: string, o: Order, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Payment complete · ${o.number}`, text: `Hello ${name},\n\nThank you, "${pname(o)}" is fully paid. The website is going live${o.domain ? ` on ${o.domain}` : ""}. Your invoices are in your account.\n${link}${SIGN.en}` }
    : { to, subject: `Paiement complet · ${o.number}`, text: `Bonjour ${name},\n\nMerci, « ${pname(o)} » est entièrement réglé. Le site passe en ligne${o.domain ? ` sur ${o.domain}` : ""}. Vos factures sont dans votre espace.\n${link}${SIGN.fr}` };
}

export function cancelledMail(to: string, name: string, o: Order, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `Order cancelled · ${o.number}`, text: `Hello ${name},\n\nOrder ${o.number} ("${pname(o)}") is cancelled. Reply to this email if you have any question.${SIGN.en}` }
    : { to, subject: `Commande annulée · ${o.number}`, text: `Bonjour ${name},\n\nLa commande ${o.number} (« ${pname(o)} ») est annulée. Répondez à cet e-mail pour toute question.${SIGN.fr}` };
}

// Jérémy écrit au client à propos de sa commande
export function adminMessageMail(to: string, name: string, o: Order, body: string, link: string, l: Locale): Mail {
  return l === "en"
    ? { to, subject: `About your project · ${o.number}`, text: `Hello ${name},\n\n${body}\n\nYou can reply to this email, or add information from your account:\n${link}${SIGN.en}` }
    : { to, subject: `À propos de votre projet · ${o.number}`, text: `Bonjour ${name},\n\n${body}\n\nVous pouvez répondre directement à cet e-mail, ou ajouter des informations depuis votre espace :\n${link}${SIGN.fr}` };
}

// Pour Jérémy
export function adminMail(to: string, subject: string, lines: string[], link: string): Mail {
  return { to, subject: `[Alpentic] ${subject}`, text: `${lines.join("\n")}\n\n${link}` };
}
