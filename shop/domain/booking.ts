// Rendez-vous d'un premier appel (automatisations) : créneaux libres calculés à partir des
// disponibilités de Jérémy, toujours en heure de Paris, quel que soit le fuseau du serveur.
import { ShopError } from "./errors.ts";

export type BookingFormat = "phone" | "video" | "meeting";
export type BookingStatus = "booked" | "cancelled" | "done";

export type Booking = {
  id: string;
  userId: string;
  offerId: string | null;
  offerNameFr: string | null;
  offerNameEn: string | null;
  format: BookingFormat;
  startsAt: Date;
  durationMin: number;
  topic: string;
  status: BookingStatus;
  // Rendez-vous pris pendant l'offre de lancement : la réduction s'applique au devis qui suivra
  launch: boolean;
  createdAt: Date;
};

// Disponibilités : pour chaque jour (0 = dimanche … 6 = samedi), des plages « HH:MM-HH:MM »
export type Agenda = {
  weekly: Record<string, string[]>;
  // Jours fermés (AAAA-MM-JJ) : fériés, vacances
  closedDays: string[];
  slotMinutes: number;
  minNoticeHours: number;
  horizonDays: number;
};

export const DEFAULT_AGENDA: Agenda = {
  weekly: { "1": ["09:00-12:00", "14:00-18:00"], "2": ["09:00-12:00", "14:00-18:00"], "3": ["09:00-12:00", "14:00-18:00"], "4": ["09:00-12:00", "14:00-18:00"], "5": ["09:00-12:00"] },
  closedDays: [],
  slotMinutes: 30,
  minNoticeHours: 24,
  horizonDays: 21,
};

const TZ = "Europe/Paris";
const RANGE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

// Décalage de Paris par rapport à UTC (en minutes) à un instant donné : +60 l'hiver, +120 l'été
function parisOffsetMinutes(at: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")!.value;
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

// « 2026-12-08 » + « 14:30 » à Paris → instant UTC
export function parisToUtc(day: string, time: string): Date {
  const naive = new Date(`${day}T${time}:00Z`);
  // Deux passes : le décalage dépend de l'instant (changement d'heure)
  const first = new Date(naive.getTime() - parisOffsetMinutes(naive) * 60e3);
  return new Date(naive.getTime() - parisOffsetMinutes(first) * 60e3);
}

// Jour (AAAA-MM-JJ) et jour de semaine à Paris d'un instant
function parisDay(at: Date): { day: string; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day: `${get("year")}-${get("month")}-${get("day")}`, weekday };
}

export function validateAgenda(a: Agenda): Agenda {
  const weekly: Record<string, string[]> = {};
  for (const [k, ranges] of Object.entries(a.weekly)) {
    if (!/^[0-6]$/.test(k)) throw new ShopError("invalid_agenda", "weekly");
    const clean = ranges.map((r) => r.replace(/\s/g, "")).filter(Boolean);
    for (const r of clean) {
      const m = RANGE.exec(r);
      if (!m || `${m[1]}:${m[2]}` >= `${m[3]}:${m[4]}`) throw new ShopError("invalid_agenda", `day${k}`);
    }
    if (clean.length) weekly[k] = clean;
  }
  if (![15, 20, 30, 45, 60, 90].includes(a.slotMinutes)) throw new ShopError("invalid_agenda", "slotMinutes");
  if (!Number.isInteger(a.minNoticeHours) || a.minNoticeHours < 0 || a.minNoticeHours > 24 * 14) throw new ShopError("invalid_agenda", "minNoticeHours");
  if (!Number.isInteger(a.horizonDays) || a.horizonDays < 1 || a.horizonDays > 90) throw new ShopError("invalid_agenda", "horizonDays");
  const closedDays = [...new Set(a.closedDays.map((d) => d.trim()).filter(Boolean))].sort();
  if (closedDays.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) throw new ShopError("invalid_agenda", "closedDays");
  return { weekly, closedDays, slotMinutes: a.slotMinutes, minNoticeHours: a.minNoticeHours, horizonDays: a.horizonDays };
}

export type Slot = { startsAt: Date; day: string; time: string };

// Créneaux libres : dans les plages du jour, après le délai minimum, avant l'horizon, hors créneaux pris
export function freeSlots(agenda: Agenda, now: Date, taken: Date[]): Slot[] {
  const takenSet = new Set(taken.map((d) => d.getTime()));
  const closed = new Set(agenda.closedDays);
  const earliest = now.getTime() + agenda.minNoticeHours * 36e5;
  const out: Slot[] = [];
  for (let i = 0; i <= agenda.horizonDays; i++) {
    const { day, weekday } = parisDay(new Date(now.getTime() + i * 864e5));
    if (closed.has(day)) continue;
    for (const range of agenda.weekly[String(weekday)] ?? []) {
      const m = RANGE.exec(range);
      if (!m) continue;
      let minutes = Number(m[1]) * 60 + Number(m[2]);
      const end = Number(m[3]) * 60 + Number(m[4]);
      for (; minutes + agenda.slotMinutes <= end; minutes += agenda.slotMinutes) {
        const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
        const startsAt = parisToUtc(day, time);
        if (startsAt.getTime() < earliest || takenSet.has(startsAt.getTime())) continue;
        out.push({ startsAt, day, time });
      }
    }
  }
  // Un même jour peut apparaître deux fois si l'horizon chevauche : on dédoublonne
  return [...new Map(out.map((s) => [s.startsAt.getTime(), s])).values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

export type BookingRequest = { offerSlug: string | null; format: BookingFormat; startsAt: string; topic: string };

export function validateBookingRequest(r: BookingRequest) {
  const format: BookingFormat = r.format === "video" || r.format === "meeting" ? r.format : "phone";
  const startsAt = new Date(r.startsAt);
  if (Number.isNaN(startsAt.getTime())) throw new ShopError("slot_unavailable", "startsAt");
  const topic = r.topic.trim();
  if (topic.length > 2000) throw new ShopError("brief_too_long", "topic");
  return { offerSlug: r.offerSlug?.trim() || null, format, startsAt, topic };
}

// Lien « Ajouter à Google Agenda » pour le client
export function googleCalendarLink(title: string, details: string, start: Date, minutes: number): string {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(start.getTime() + minutes * 60e3);
  const q = new URLSearchParams({ action: "TEMPLATE", text: title, details, dates: `${f(start)}/${f(end)}` });
  return `https://calendar.google.com/calendar/render?${q}`;
}

// « mardi 8 décembre, 14:30 » en heure de Paris
export function formatSlot(at: Date, locale: "fr" | "en"): string {
  return at.toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}
