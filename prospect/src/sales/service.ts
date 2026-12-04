// Cas d'usage du suivi commercial. Le bot Telegram et le tableau de bord passent tous deux par
// ici : mêmes règles, même journal, mêmes alertes dans le groupe, quel que soit le canal.
import type { App } from "../app.ts";
import type { LeadRow, SellerRow } from "../db/schema.ts";
import { esc } from "../bot/format.ts";
import { MILESTONES, RIGHT_INFO, STAGE, SELLER_RIGHTS, actorName, canWork, may, statusForStage, takeRefusal, type Actor, type SalesStage, type SellerRight } from "./domain.ts";
import { INVITE_DAYS, LOGIN_MINUTES, hashToken, looksLikeToken, newToken } from "./tokens.ts";

export type Result<T = LeadRow> = { ok: true; lead: T } | { ok: false; error: string };

export const sellerActor = (s: SellerRow): Actor => ({ kind: "seller", id: s.id, name: s.name, rights: s.rights });
const sellerRef = (a: Actor) => (a.kind === "seller" ? { sellerId: a.id } : {});
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000);
const NOTE_MAX = 1000;

// ── Comptes ─────────────────────────────────────────────────────────────────

export async function inviteSeller(app: App, rawName: string): Promise<{ seller: SellerRow; token: string } | { error: string }> {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) return { error: "Le nom doit faire entre 2 et 60 caractères." };
  const token = newToken();
  const seller = await app.repo.sellers.create(name, hashToken(token), inDays(INVITE_DAYS));
  await app.repo.events.log("seller", `Commercial ajouté : ${name}`, { sellerId: seller.id });
  return { seller, token };
}

// Nouveau lien : délie l'ancien compte Telegram, l'ancien lien ne marche plus
export async function renewInvite(app: App, sellerId: number): Promise<string | null> {
  const seller = await app.repo.sellers.byId(sellerId);
  if (!seller) return null;
  const token = newToken();
  await app.repo.sellers.resetInvite(sellerId, hashToken(token), inDays(INVITE_DAYS));
  await app.repo.events.log("seller", `Nouveau lien d'invitation pour ${seller.name} (Telegram délié)`, { sellerId });
  return token;
}

export async function linkTelegram(
  app: App,
  token: string,
  tg: { id: number; username?: string },
): Promise<{ ok: true; seller: SellerRow } | { ok: false; error: string }> {
  if (!looksLikeToken(token)) return { ok: false, error: "Lien d'invitation invalide." };
  if (tg.id === (app.config.TELEGRAM_ADMIN_ID ?? app.config.TELEGRAM_CHAT_ID)) return { ok: false, error: "Ce compte est celui de l'administrateur." };
  const already = await app.repo.sellers.byTelegram(tg.id);
  if (already) return { ok: false, error: `Ce compte Telegram est déjà lié à ${already.name}.` };
  const seller = await app.repo.sellers.linkByInvite(hashToken(token), tg.id, tg.username ?? null);
  if (!seller) return { ok: false, error: "Ce lien d'invitation est expiré ou a déjà servi. Demande-en un nouveau." };
  await app.repo.events.log("seller", `${seller.name} a lié son compte Telegram${tg.username ? ` (@${tg.username})` : ""}`, { sellerId: seller.id });
  return { ok: true, seller };
}

export async function loginLink(app: App, seller: SellerRow): Promise<string> {
  const token = newToken();
  await app.repo.sellers.createLogin(seller.id, hashToken(token), new Date(Date.now() + LOGIN_MINUTES * 60_000));
  return `${app.config.PUBLIC_URL.replace(/\/$/, "")}/connexion/${token}`;
}

export async function consumeLogin(app: App, token: string): Promise<SellerRow | null> {
  if (!looksLikeToken(token)) return null;
  const seller = await app.repo.sellers.consumeLogin(hashToken(token));
  if (seller) await app.repo.events.log("seller", `${seller.name} s'est connecté au tableau de bord`, { sellerId: seller.id });
  return seller;
}

export async function setSellerActive(app: App, sellerId: number, active: boolean): Promise<number> {
  const seller = await app.repo.sellers.byId(sellerId);
  if (!seller) return 0;
  await app.repo.sellers.update(sellerId, { active });
  // Un compte désactivé rend ses prospects en cours : ils redeviennent disponibles
  const released = active ? 0 : await app.repo.sales.releaseAll(sellerId);
  await app.repo.events.log("seller", `${seller.name} ${active ? "réactivé" : `désactivé${released ? `, ${released} prospect${released > 1 ? "s" : ""} libéré${released > 1 ? "s" : ""}` : ""}`}`, { sellerId });
  return released;
}

export async function setSellerRights(app: App, sellerId: number, wanted: readonly string[]) {
  const seller = await app.repo.sellers.byId(sellerId);
  if (!seller) return;
  const rights = SELLER_RIGHTS.filter((r) => wanted.includes(r));
  await app.repo.sellers.update(sellerId, { rights });
  const labels = rights.map((r) => RIGHT_INFO[r].label.toLowerCase());
  await app.repo.events.log("seller", `Droits de ${seller.name} : ${labels.join(", ") || "aucun en plus du suivi de ses prospects"}`, { sellerId });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Adresse du compte sur le site : c'est elle qui ouvre la page des devis
export async function setSellerEmail(app: App, sellerId: number, raw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = raw.trim().toLowerCase();
  if (email && (!EMAIL.test(email) || email.length > 200)) return { ok: false, error: "Adresse e-mail invalide." };
  const taken = email ? await app.repo.sellers.byEmail(email) : null;
  if (taken && taken.id !== sellerId) return { ok: false, error: `Adresse déjà utilisée par ${taken.name}.` };
  await app.repo.sellers.update(sellerId, { email: email || null });
  return { ok: true };
}

// ── Prospects ───────────────────────────────────────────────────────────────

export async function takeLead(app: App, seller: SellerRow, leadId: number): Promise<Result> {
  if (!seller.active) return { ok: false, error: "Compte désactivé." };
  if (!seller.rights.includes("prendre")) return { ok: false, error: "Tu ne peux pas te servir : demande à Jérémy de te confier des prospects." };
  const taken = await app.repo.sales.take(leadId, seller.id);
  if (!taken) {
    const lead = await app.repo.leads.byId(leadId);
    if (!lead) return { ok: false, error: "Prospect introuvable." };
    return { ok: false, error: takeRefusal(lead, seller.id) ?? "Ce prospect n'est pas disponible." };
  }
  await app.repo.events.log("lead.assigned", `${seller.name} prend ${taken.name}`, { leadId, sellerId: seller.id });
  await app.notify.text(`🙋 <b>${esc(seller.name)}</b> prend <b>${esc(taken.name)}</b>, ${esc(taken.commune ?? "")}`);
  return { ok: true, lead: taken };
}

// Attribution par l'admin depuis le tableau de bord (null : le prospect redevient libre)
export async function assignLead(app: App, leadId: number, sellerId: number | null): Promise<Result> {
  const lead = await app.repo.leads.byId(leadId);
  if (!lead) return { ok: false, error: "Prospect introuvable." };
  if (sellerId === null) {
    await app.repo.sales.assign(leadId, null);
    await app.repo.events.log("lead.released", `${lead.name} redevient libre`, { leadId });
    return { ok: true, lead };
  }
  const seller = await app.repo.sellers.byId(sellerId);
  if (!seller?.active) return { ok: false, error: "Commercial introuvable ou désactivé." };
  await app.repo.sales.assign(leadId, sellerId);
  await app.repo.events.log("lead.assigned", `${lead.name} attribué à ${seller.name}`, { leadId, sellerId });
  if (seller.telegram_id) await app.notify.direct(seller.telegram_id, `📌 Jérémy t'a confié <b>${esc(lead.name)}</b>. /fiche ${lead.id}`);
  return { ok: true, lead };
}

export async function releaseLead(app: App, actor: Actor, leadId: number): Promise<Result> {
  const lead = await app.repo.leads.byId(leadId);
  if (!lead || !canWork(actor, lead)) return { ok: false, error: "Ce prospect n'est pas dans ton portefeuille." };
  if (lead.assigned_to === null) return { ok: false, error: "Ce prospect est déjà libre." };
  await app.repo.sales.assign(leadId, null);
  await app.repo.events.log("lead.released", `${actorName(actor)} lâche ${lead.name}`, { leadId, ...sellerRef(actor) });
  return { ok: true, lead };
}

export async function changeStage(app: App, actor: Actor, leadId: number, stage: SalesStage): Promise<Result> {
  const lead = await app.repo.leads.byId(leadId);
  if (!lead || !canWork(actor, lead)) return { ok: false, error: "Ce prospect n'est pas dans ton portefeuille." };
  if (lead.assigned_to === null) return { ok: false, error: "Ce prospect n'est attribué à personne." };
  if (lead.stage === stage) return { ok: true, lead };
  await app.repo.sales.setStage(leadId, stage, statusForStage(lead.status, stage));
  const s = STAGE[stage];
  await app.repo.events.log("lead.stage", `${lead.name} : ${s.label}`, { leadId, ...sellerRef(actor), data: { from: lead.stage, to: stage } });
  if (MILESTONES.has(stage)) await app.notify.text(`${s.emoji} <b>${esc(actorName(actor))}</b> · ${esc(lead.name)} : <b>${esc(s.label)}</b>`);
  return { ok: true, lead: (await app.repo.leads.byId(leadId))! };
}

// « Ne plus contacter » : perdu, opposition enregistrée (RGPD) et brouillons en attente écartés
export async function stopLead(app: App, actor: Actor, leadId: number): Promise<Result> {
  const lead = await app.repo.leads.byId(leadId);
  if (!lead || !canWork(actor, lead)) return { ok: false, error: "Ce prospect n'est pas dans ton portefeuille." };
  await app.repo.sales.setStage(leadId, "perdu", "do_not_contact");
  await app.repo.optouts.addForLead(leadId, `demande relevée par ${actorName(actor)}`);
  await app.repo.drafts.rejectPendingForLead(leadId);
  await app.repo.events.log("optout", `${lead.name} ne veut plus être contacté (noté par ${actorName(actor)})`, { leadId, ...sellerRef(actor) });
  return { ok: true, lead: (await app.repo.leads.byId(leadId))! };
}

export async function addNote(app: App, actor: Actor, leadId: number, rawText: string): Promise<Result> {
  const text = rawText.trim();
  if (!text) return { ok: false, error: "Note vide." };
  const lead = await app.repo.leads.byId(leadId);
  if (!lead || !canWork(actor, lead)) return { ok: false, error: "Ce prospect n'est pas dans ton portefeuille." };
  await app.repo.events.log("lead.note", text.slice(0, NOTE_MAX), { leadId, ...sellerRef(actor) });
  return { ok: true, lead };
}

// Nouvelle étude par l'agent : droit « etude », sur un prospect de son portefeuille
export async function canResearch(actor: Actor, lead: LeadRow | null): Promise<string | null> {
  if (!lead || !canWork(actor, lead)) return "Ce prospect n'est pas dans ton portefeuille.";
  if (!may(actor, "etude")) return "Tu n'as pas le droit de relancer une étude.";
  if (["won", "do_not_contact"].includes(lead.status)) return "Ce prospect n'a pas besoin d'une nouvelle étude.";
  return null;
}

export type { SellerRight };
