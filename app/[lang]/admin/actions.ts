"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as admin from "@/shop/application/admin";
import { sendAdminMessage } from "@/shop/application/messages";
import { setBookingStatus } from "@/shop/application/bookings";
import { shop } from "@/shop/container";
import { parseEur } from "@/shop/domain/money";
import { parseMilestones } from "@/shop/domain/milestone";
import type { OfferInput } from "@/shop/domain/offer";
import { attempt, str } from "@/lib/shop-actions";
import { getUser } from "@/lib/shop-session";
import type { FormState } from "@/components/shop/form";

// Chaque action relit la session : l'autorisation est vérifiée par le cas d'usage, jamais supposée.

const done = (ok: string): FormState => ({ ok, at: Date.now() });
const cents = (fd: FormData, k: string) => parseEur(str(fd, k)) ?? -1;
const intOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

async function run(fn: (d: Awaited<ReturnType<typeof shop>>, me: Awaited<ReturnType<typeof getUser>>) => Promise<unknown>, ok: string, path?: string): Promise<FormState> {
  const r = await attempt("fr", async () => fn(await shop(), await getUser()));
  if (!r.ok) return r.state;
  if (path) revalidatePath(path);
  return done(ok);
}

export async function setPriceAction(id: string, _: FormState, fd: FormData) {
  return run((d, me) => admin.setPrice(d, me, id, cents(fd, "price"), Number(str(fd, "depositPct"))), "Prix enregistré, le client est prévenu.", `/admin/commandes/${id}`);
}

// Devis préparé : on ouvre ensuite la commande créée
export async function createQuoteAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt("fr", async () =>
    admin.createQuote(await shop(), await getUser(), {
      customerId: str(fd, "customerId"),
      offerId: str(fd, "offerId"),
      projectName: str(fd, "projectName"),
      brief: str(fd, "brief"),
      priceCents: cents(fd, "price"),
      depositPct: Number(str(fd, "depositPct")),
      milestones: parseMilestones(str(fd, "milestones")),
    }),
  );
  if (!r.ok) return r.state;
  revalidatePath("/admin");
  redirect(`/admin/commandes/${r.value.id}`);
}

export async function milestoneReadyAction(orderId: string, milestoneId: string, _: FormState) {
  return run((d, me) => admin.markMilestoneReady(d, me, orderId, milestoneId), "Étape marquée livrée : le client est prévenu et peut la régler.", `/admin/commandes/${orderId}`);
}

export async function deliverAction(id: string, _: FormState, fd: FormData) {
  return run((d, me) => admin.markDelivered(d, me, id, str(fd, "previewUrl")), "Livré : le client a reçu le lien et peut payer le solde.", `/admin/commandes/${id}`);
}

export async function reopenAction(id: string, _: FormState) {
  return run((d, me) => admin.reopen(d, me, id), "Commande repassée en production.", `/admin/commandes/${id}`);
}

export async function cancelAction(id: string, _: FormState, fd: FormData) {
  return run((d, me) => admin.cancel(d, me, id, str(fd, "reason")), "Commande annulée. Remboursement éventuel à faire dans Stripe.", `/admin/commandes/${id}`);
}

export async function noteAction(id: string, _: FormState, fd: FormData) {
  return run((d, me) => admin.saveNote(d, me, id, str(fd, "note")), "Note enregistrée.");
}

function offerFromForm(fd: FormData): OfferInput {
  return {
    category: str(fd, "category") === "automation" ? "automation" : "web",
    slug: str(fd, "slug"),
    nameFr: str(fd, "nameFr"),
    nameEn: str(fd, "nameEn"),
    pitchFr: str(fd, "pitchFr"),
    pitchEn: str(fd, "pitchEn"),
    includesFr: str(fd, "includesFr").split("\n"),
    includesEn: str(fd, "includesEn").split("\n"),
    optionsFr: str(fd, "optionsFr").split("\n"),
    optionsEn: str(fd, "optionsEn").split("\n"),
    // Aligné ligne à ligne sur optionsFr : vide = 0, illisible = -1 (refusé par le domaine)
    optionsPriceCents: str(fd, "optionsPrice").split("\n").map((l) => (l.trim() ? (parseEur(l) ?? -1) : 0)),
    priceCents: cents(fd, "price"),
    launchPriceCents: str(fd, "launchPrice").trim() ? cents(fd, "launchPrice") : null,
    launchPerkFr: str(fd, "launchPerkFr"),
    launchPerkEn: str(fd, "launchPerkEn"),
    quoteOnly: fd.get("quoteOnly") === "on",
    depositPct: intOrNull(str(fd, "depositPct")),
    hostingYearlyCents: parseEur(str(fd, "hosting") || "0") ?? -1,
    active: fd.get("active") === "on",
    position: Number(str(fd, "position") || 0),
  };
}

export async function createOfferAction(_: FormState, fd: FormData) {
  return run((d, me) => admin.createOffer(d, me, offerFromForm(fd)), "Offre créée.", "/admin/offres");
}

export async function updateOfferAction(id: string, _: FormState, fd: FormData) {
  return run((d, me) => admin.updateOffer(d, me, id, offerFromForm(fd)), "Offre enregistrée.", "/admin/offres");
}

export async function settingsAction(_: FormState, fd: FormData) {
  return run(
    (d, me) =>
      admin.updateSettings(d, me, {
        depositPct: Number(str(fd, "depositPct")),
        vatRate: Number(str(fd, "vatRate").replace(",", ".")),
        previewDomain: str(fd, "previewDomain"),
        ordersOpen: fd.get("ordersOpen") === "on",
        launchEndsOn: str(fd, "launchEndsOn").trim() || null,
        launchSlots: str(fd, "launchSlots").trim() === "" ? null : Number(str(fd, "launchSlots")),
        agenda: {
          weekly: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), str(fd, `day${d}`).split(",")])),
          closedDays: str(fd, "closedDays").split(/[\s,]+/),
          slotMinutes: Number(str(fd, "slotMinutes")),
          minNoticeHours: Number(str(fd, "minNoticeHours")),
          horizonDays: Number(str(fd, "horizonDays")),
        },
      }),
    "Réglages enregistrés. Ils s'appliquent aux nouvelles commandes.",
    "/admin/reglages",
  );
}

export async function adminMessageAction(id: string, _: FormState, fd: FormData) {
  return run((d, me) => sendAdminMessage(d, me, id, str(fd, "body")), "Message envoyé au client par e-mail.", `/admin/commandes/${id}`);
}

export async function bookingStatusAction(id: string, status: "cancelled" | "done", _: FormState) {
  return run((d, me) => setBookingStatus(d, me, id, status), status === "done" ? "Rendez-vous marqué comme fait." : "Rendez-vous annulé, le client est prévenu.", "/admin/rendez-vous");
}
