import { ShopError } from "../domain/errors.ts";
import { formatSlot, freeSlots, googleCalendarLink, validateBookingRequest, type Booking, type BookingFormat, type BookingRequest, type BookingStatus } from "../domain/booking.ts";
import { launchState } from "../domain/launch.ts";
import type { User } from "../domain/user.ts";
import type { Deps, Mail } from "../ports/index.ts";
import { requireAdmin } from "./auth.ts";
import { adminMail } from "./notifications.ts";
import { catalog, launchUsed } from "./orders.ts";

// Ce qu'il faut pour prendre rendez-vous : créneaux libres, offres d'automatisation, offre de lancement
export async function bookingOptions(d: Deps) {
  const now = d.clock.now();
  const settings = await d.repos.settings.get();
  const to = new Date(now.getTime() + (settings.agenda.horizonDays + 1) * 864e5);
  const [taken, cat] = await Promise.all([d.repos.bookings.takenBetween(now, to), catalog(d, "automation")]);
  return { slots: freeSlots(settings.agenda, now, taken), offers: cat.offers, launch: cat.launch, slotMinutes: settings.agenda.slotMinutes };
}

const FORMAT: Record<"fr" | "en", Record<BookingFormat, string>> = {
  fr: { phone: "appel téléphonique", video: "visio", meeting: "rencontre en Savoie" },
  en: { phone: "phone call", video: "video call", meeting: "meeting in Savoie" },
};
export const formatLabel = (f: BookingFormat, l: "fr" | "en") => FORMAT[l][f];

function confirmationMail(user: User, b: Booking, link: string): Mail {
  const l = user.locale;
  const when = formatSlot(b.startsAt, l);
  const offerName = l === "en" ? b.offerNameEn : b.offerNameFr;
  const what = offerName ?? (l === "en" ? "your project" : "votre projet");
  const about = offerName ? (l === "en" ? `“${offerName}”` : `« ${offerName} »`) : what;
  const cal = googleCalendarLink(l === "en" ? "Call with Alpentic" : "Rendez-vous avec Alpentic", what, b.startsAt, b.durationMin);
  const how =
    b.format === "phone"
      ? l === "en" ? `I'll call you on ${user.phone ?? "the number in your profile"}.` : `Je vous appelle au ${user.phone ?? "numéro de votre profil"}.`
      : b.format === "video"
        ? l === "en" ? "I'll email you the video link the day before." : "Je vous envoie le lien de la visio la veille."
        : l === "en" ? "I'll confirm the meeting place by email." : "Je vous confirme le lieu par e-mail.";
  return l === "en"
    ? { to: user.email, subject: `Call booked · ${when}`, text: `Hello ${user.name},\n\nOur ${formatLabel(b.format, l)} about ${about} is booked for ${when} (Paris time, ${b.durationMin} min). ${how}${b.launch ? "\n\nYou booked during the launch offer: the discount applies to your quote." : ""}\n\nAdd it to your calendar: ${cal}\nManage it from your account: ${link}\n\nJérémy, Alpentic` }
    : { to: user.email, subject: `Rendez-vous confirmé · ${when}`, text: `Bonjour ${user.name},\n\nNotre rendez-vous (${formatLabel(b.format, l)}) au sujet de ${about} est confirmé pour le ${when} (${b.durationMin} min). ${how}${b.launch ? "\n\nVous avez réservé pendant l'offre de lancement : la réduction s'appliquera à votre devis." : ""}\n\nL'ajouter à votre agenda : ${cal}\nLe gérer depuis votre espace : ${link}\n\nJérémy, Alpentic` };
}

export async function bookCall(d: Deps, user: User, req: BookingRequest): Promise<Booking> {
  const r = validateBookingRequest(req);
  const booking = await d.tx(async (repos) => {
    const now = d.clock.now();
    const settings = await repos.settings.get();
    if (!settings.ordersOpen) throw new ShopError("orders_closed");
    // Le créneau doit faire partie des créneaux libres, recalculés ici (jamais ceux envoyés par le navigateur)
    const to = new Date(now.getTime() + (settings.agenda.horizonDays + 1) * 864e5);
    const free = freeSlots(settings.agenda, now, await repos.bookings.takenBetween(now, to));
    if (!free.some((s) => s.startsAt.getTime() === r.startsAt.getTime())) throw new ShopError("slot_unavailable", "startsAt");
    let offer = null;
    if (r.offerSlug) {
      offer = await repos.offers.bySlug(r.offerSlug);
      if (!offer || !offer.active || offer.category !== "automation") offer = null;
    }
    const launch = launchState(settings, now, await launchUsed(repos)).active;
    const b = await repos.bookings.create({
      userId: user.id,
      offerId: offer?.id ?? null,
      offerNameFr: offer?.nameFr ?? null,
      offerNameEn: offer?.nameEn ?? null,
      format: r.format,
      startsAt: r.startsAt,
      durationMin: settings.agenda.slotMinutes,
      topic: r.topic,
      launch,
    });
    if (!b) throw new ShopError("slot_unavailable", "startsAt");
    await repos.audit.record({ actorId: user.id, orderId: null, action: "booking.created", data: { bookingId: b.id, at: b.startsAt.toISOString() } });
    return b;
  });
  const link = `${d.config.baseUrl}${user.locale === "en" ? "/en" : ""}/compte`;
  await d.mailer.send(confirmationMail(user, booking, link));
  await d.mailer.send({
    ...adminMail(
      d.config.notifyEmail,
      `Rendez-vous ${formatSlot(booking.startsAt, "fr")} · ${user.name}`,
      [
        `${user.name}${user.company ? ` (${user.company})` : ""} <${user.email}>${user.phone ? ` · ${user.phone}` : ""}`,
        `${formatLabel(booking.format, "fr")} · ${booking.offerNameFr ?? "sujet libre"}${booking.launch ? " · offre de lancement" : ""}`,
        "",
        booking.topic || "(pas de précision)",
      ],
      `${d.config.baseUrl}/admin/rendez-vous`,
    ),
    replyTo: user.email,
  });
  return booking;
}

export async function myBookings(d: Deps, user: User): Promise<Booking[]> {
  return d.repos.bookings.listByUser(user.id);
}

// Rendez-vous confirmés à venir (ou commencés depuis moins d'une heure), du plus proche au plus lointain
export async function myUpcomingBookings(d: Deps, user: User): Promise<Booking[]> {
  const since = d.clock.now().getTime() - 36e5;
  return (await myBookings(d, user)).filter((b) => b.status === "booked" && b.startsAt.getTime() > since).reverse();
}

export async function cancelBookingByClient(d: Deps, user: User, id: string) {
  const b = await d.repos.bookings.byId(id);
  if (!b || b.userId !== user.id) throw new ShopError("not_found");
  if (b.status !== "booked") throw new ShopError("invalid_transition");
  await d.repos.bookings.setStatus(id, "cancelled");
  await d.repos.audit.record({ actorId: user.id, orderId: null, action: "booking.cancelled_by_client", data: { bookingId: id } });
  await d.mailer.send(adminMail(d.config.notifyEmail, `Rendez-vous annulé · ${formatSlot(b.startsAt, "fr")}`, [`${user.name} <${user.email}>`], `${d.config.baseUrl}/admin/rendez-vous`));
}

export async function upcomingBookings(d: Deps, me: User | null) {
  requireAdmin(me);
  // Depuis le début du jour : on voit encore les rendez-vous de la journée
  const from = new Date(d.clock.now().getTime() - 12 * 36e5);
  return d.repos.bookings.listFrom(from);
}

export async function setBookingStatus(d: Deps, me: User | null, id: string, status: Exclude<BookingStatus, "booked">) {
  const admin = requireAdmin(me);
  const b = await d.repos.bookings.byId(id);
  if (!b) throw new ShopError("not_found");
  if (b.status !== "booked") throw new ShopError("invalid_transition");
  await d.repos.bookings.setStatus(id, status);
  await d.repos.audit.record({ actorId: admin.id, orderId: null, action: `booking.${status}`, data: { bookingId: id } });
  if (status === "cancelled") {
    const c = b.customer;
    await d.mailer.send(
      c.locale === "en"
        ? { to: c.email, subject: "Call cancelled", text: `Hello ${c.name},\n\nI have to cancel our call on ${formatSlot(b.startsAt, "en")}. Please pick another slot from your account, or reply to this email.\n\nJérémy, Alpentic`, replyTo: d.config.notifyEmail }
        : { to: c.email, subject: "Rendez-vous annulé", text: `Bonjour ${c.name},\n\nJe dois annuler notre rendez-vous du ${formatSlot(b.startsAt, "fr")}. Choisissez un autre créneau depuis votre espace, ou répondez à cet e-mail.\n\nJérémy, Alpentic`, replyTo: d.config.notifyEmail },
    );
  }
}
