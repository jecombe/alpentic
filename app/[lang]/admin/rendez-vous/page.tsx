import { formatLabel, upcomingBookings } from "@/shop/application/bookings";
import { formatSlot } from "@/shop/domain/booking";
import { ActionForm } from "@/components/shop/form";
import { bookingStatusAction } from "../actions";
import { pageDeps, requirePageAdmin } from "@/lib/shop-session";

// Dépend de la session : rendu à la requête
export const instant = false;

const STATUS = { booked: "Confirmé", cancelled: "Annulé", done: "Fait" } as const;

export default async function AdminBookings() {
  const list = await upcomingBookings(await pageDeps(), await requirePageAdmin());
  const upcoming = list.filter((b) => b.status === "booked");
  return (
    <>
      <h1 className="t-h2">Rendez-vous</h1>
      <p className="mt-3 text-muted">
        {upcoming.length} à venir. Les disponibilités se règlent dans Réglages.
      </p>
      {list.length === 0 ? (
        <p className="mt-10 text-muted">Aucun rendez-vous à venir.</p>
      ) : (
        <ul className="mt-8 border-t border-rule">
          {list.map((b) => (
            <li key={b.id} className={`grid gap-x-6 gap-y-3 border-b border-rule py-5 md:grid-cols-12 ${b.status !== "booked" ? "opacity-55" : ""}`}>
              <div className="md:col-span-4">
                <p className="t-h3 first-letter:uppercase">{formatSlot(b.startsAt, "fr")}</p>
                <p className="t-label mt-1 text-muted">
                  {formatLabel(b.format, "fr")} · {b.durationMin} min · {STATUS[b.status]}
                  {b.launch && <span className="ml-2 rounded-full bg-signal px-2 py-0.5 text-ink">Offre de lancement</span>}
                </p>
              </div>
              <div className="text-[0.95rem] md:col-span-5">
                <p>
                  {b.customer.name}
                  {b.customer.company && ` · ${b.customer.company}`}
                </p>
                <p className="mt-0.5">
                  <a href={`mailto:${b.customer.email}`} className="link-u">
                    {b.customer.email}
                  </a>
                  {b.customer.phone && (
                    <>
                      {" · "}
                      <a href={`tel:${b.customer.phone.replace(/\s/g, "")}`} className="link-u">
                        {b.customer.phone}
                      </a>
                    </>
                  )}
                </p>
                <p className="mt-2 text-muted">
                  <span className="text-ink">{b.offerNameFr ?? "Sujet libre"}</span>
                  {b.topic && ` · ${b.topic}`}
                </p>
              </div>
              {b.status === "booked" && (
                <div className="flex flex-wrap items-start gap-2 md:col-span-3 md:justify-end [&_form>div]:mt-0">
                  <a href={`/admin/devis?client=${b.customer.id}${b.offerId ? `&offre=${b.offerId}` : ""}`} className="link-u self-center whitespace-nowrap">
                    Faire un devis
                  </a>
                  <ActionForm action={bookingStatusAction.bind(null, b.id, "done")} submit="Fait" tone="ghost" />
                  <ActionForm action={bookingStatusAction.bind(null, b.id, "cancelled")} submit="Annuler" tone="ghost" confirm="Annuler ce rendez-vous ? Le client sera prévenu par e-mail." />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
