"use server";

import { redirect } from "next/navigation";
import * as auth from "@/shop/application/auth";
import * as orders from "@/shop/application/orders";
import { updateProfile } from "@/shop/application/profile";
import { createSellerQuote } from "@/shop/application/sales";
import { parseEur } from "@/shop/domain/money";
import { sendClientMessage } from "@/shop/application/messages";
import { bookCall, cancelBookingByClient } from "@/shop/application/bookings";
import type { BookingFormat } from "@/shop/domain/booking";
import { revalidatePath } from "next/cache";
import { shop } from "@/shop/container";
import type { DomainMode } from "@/shop/domain/order";
import { attempt, str } from "@/lib/shop-actions";
import { clearSessionCookie, clientIp, getUser, safeNext, sessionToken, setSessionCookie } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { lp, type Locale } from "@/lib/i18n";
import type { FormState } from "@/components/shop/form";

// Adaptateur entrant : chaque action lit le formulaire, appelle un cas d'usage, puis redirige.

const home = (l: Locale) => lp(l, "/compte");

export async function loginAction(l: Locale, next: string, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => auth.login(await shop(), { email: str(fd, "email"), password: str(fd, "password"), ip: await clientIp() }));
  if (!r.ok) return r.state;
  await setSessionCookie(r.value);
  redirect(safeNext(next, home(l)));
}

export async function signupAction(l: Locale, next: string, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () =>
    auth.signup(await shop(), {
      email: str(fd, "email"),
      password: str(fd, "password"),
      name: str(fd, "name"),
      kind: str(fd, "kind") === "particulier" ? "particulier" : "pro",
      company: str(fd, "company"),
      siret: str(fd, "siret"),
      phone: str(fd, "phone"),
      locale: l,
    }),
  );
  if (!r.ok) return r.state;
  await setSessionCookie(r.value);
  redirect(safeNext(next, home(l)));
}

export async function logoutAction(l: Locale) {
  const token = await sessionToken();
  if (token) await auth.logout(await shop(), token);
  await clearSessionCookie();
  redirect(lp(l, "/compte/connexion"));
}

export async function requestResetAction(l: Locale, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => auth.requestPasswordReset(await shop(), str(fd, "email"), await clientIp()));
  return r.ok ? { ok: shopText(l).reset.sent, at: Date.now() } : r.state;
}

export async function resetAction(l: Locale, token: string, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => auth.resetPassword(await shop(), token, str(fd, "password")));
  if (!r.ok) return r.state;
  await setSessionCookie(r.value);
  redirect(home(l));
}

export async function resendVerifyAction(l: Locale, _: FormState): Promise<FormState> {
  const r = await attempt(l, async () => auth.resendVerification(await shop(), auth.requireUser(await getUser())));
  return r.ok ? { ok: shopText(l).verify.resent, at: Date.now() } : r.state;
}

export async function profileAction(l: Locale, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => {
    const user = auth.requireUser(await getUser());
    return updateProfile(await shop(), user, {
      name: str(fd, "name"),
      kind: str(fd, "kind") === "particulier" ? "particulier" : "pro",
      company: str(fd, "company"),
      siret: str(fd, "siret"),
      vatNumber: str(fd, "vatNumber"),
      phone: str(fd, "phone"),
      address: str(fd, "address"),
      locale: str(fd, "locale") === "en" ? "en" : "fr",
    });
  });
  return r.ok ? { ok: shopText(l).profile.saved, at: Date.now() } : r.state;
}

export async function passwordAction(l: Locale, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => auth.changePassword(await shop(), auth.requireUser(await getUser()), str(fd, "current"), str(fd, "next")));
  if (!r.ok) return r.state;
  await setSessionCookie(r.value);
  return { ok: shopText(l).profile.changed, at: Date.now() };
}

// Commande : à prix fixe, on enchaîne directement sur la page de paiement de l'acompte
export async function placeOrderAction(l: Locale, offerSlug: string, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => {
    const d = await shop();
    const user = auth.requireUser(await getUser());
    const order = await orders.placeOrder(d, user, offerSlug, {
      projectName: str(fd, "projectName"),
      brief: str(fd, "brief"),
      domainMode: (["own", "buy", "later"].includes(str(fd, "domainMode")) ? str(fd, "domainMode") : "later") as DomainMode,
      domain: str(fd, "domain"),
      acceptTerms: fd.get("acceptTerms") === "on",
      waiveWithdrawal: fd.get("waiveWithdrawal") === "on",
      options: fd.getAll("option").map(Number),
    });
    // Numéro donné à la commande : enregistré dans le profil pour pouvoir rappeler le client
    const phone = str(fd, "phone").trim();
    if (phone && phone !== user.phone) {
      await updateProfile(d, user, { name: user.name, kind: user.kind, company: user.company, siret: user.siret, vatNumber: user.vatNumber, phone, address: user.address, locale: user.locale });
    }
    if (order.status !== "pending_deposit") return { order, pay: null };
    // Si Stripe est indisponible, la commande existe quand même : le client paiera depuis son espace
    const pay = await orders.startPayment(d, user, order.id).catch((e) => {
      console.error("Paiement", e);
      return null;
    });
    return { order, pay };
  });
  if (!r.ok) return r.state;
  redirect(r.value.pay ?? lp(l, `/compte/commandes/${r.value.order.id}`));
}

export async function payAction(l: Locale, orderId: string, _: FormState, fd?: FormData): Promise<FormState> {
  // Devis préparé par Jérémy : les cases des CGV sont sur le formulaire de paiement
  const consent = fd?.has("acceptTerms") || fd?.has("waiveWithdrawal") ? { acceptTerms: fd.get("acceptTerms") === "on", waiveWithdrawal: fd.get("waiveWithdrawal") === "on" } : undefined;
  const r = await attempt(l, async () => orders.startPayment(await shop(), auth.requireUser(await getUser()), orderId, consent));
  if (!r.ok) return r.state;
  redirect(r.value);
}

export async function cancelOrderAction(l: Locale, orderId: string, _: FormState): Promise<FormState> {
  const r = await attempt(l, async () => orders.cancelByClient(await shop(), auth.requireUser(await getUser()), orderId));
  if (!r.ok) return r.state;
  redirect(lp(l, `/compte/commandes/${orderId}`));
}

// Le client ajoute une information à sa commande
export async function orderMessageAction(l: Locale, orderId: string, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => sendClientMessage(await shop(), auth.requireUser(await getUser()), orderId, str(fd, "body")));
  if (!r.ok) return r.state;
  revalidatePath(lp(l, `/compte/commandes/${orderId}`));
  return { ok: shopText(l).order.talkSent, at: Date.now() };
}

// Rendez-vous d'un premier appel (automatisations)
export async function bookCallAction(l: Locale, _: FormState, fd: FormData): Promise<FormState> {
  const r = await attempt(l, async () => {
    const d = await shop();
    const user = auth.requireUser(await getUser());
    const phone = str(fd, "phone").trim();
    if (phone && phone !== user.phone) {
      await updateProfile(d, user, { name: user.name, kind: user.kind, company: user.company, siret: user.siret, vatNumber: user.vatNumber, phone, address: user.address, locale: user.locale });
      user.phone = phone;
    }
    return bookCall(d, user, {
      offerSlug: str(fd, "offerSlug"),
      format: str(fd, "format") as BookingFormat,
      startsAt: str(fd, "startsAt"),
      topic: str(fd, "topic"),
    });
  });
  if (!r.ok) return r.state;
  redirect(`${lp(l, "/compte")}?rdv=1`);
}

export async function cancelBookingAction(l: Locale, id: string, _: FormState): Promise<FormState> {
  const r = await attempt(l, async () => cancelBookingByClient(await shop(), auth.requireUser(await getUser()), id));
  if (!r.ok) return r.state;
  revalidatePath(lp(l, "/compte"));
  return { ok: shopText(l).book.status.cancelled, at: Date.now() };
}

// Devis d'un commercial : le cas d'usage vérifie son droit, le prix et le client
export async function createSellerQuoteAction(_: FormState, fd: FormData): Promise<FormState> {
  const prospect = Number(str(fd, "prospectId"));
  const r = await attempt("fr", async () =>
    createSellerQuote(await shop(), await getUser(), {
      customerEmail: str(fd, "customerEmail"),
      offerId: str(fd, "offerId"),
      projectName: str(fd, "projectName"),
      brief: str(fd, "brief"),
      priceCents: parseEur(str(fd, "price")) ?? -1,
      prospectId: Number.isInteger(prospect) && prospect > 0 ? prospect : undefined,
    }),
  );
  if (!r.ok) return r.state;
  revalidatePath("/compte/devis");
  redirect(`/compte/devis?cree=${encodeURIComponent(r.value.number)}`);
}
