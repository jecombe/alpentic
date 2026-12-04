import Link from "next/link";
import { myOrders } from "@/shop/application/orders";
import { quoterOf } from "@/shop/application/sales";
import { formatLabel, myUpcomingBookings } from "@/shop/application/bookings";
import { formatSlot } from "@/shop/domain/booking";
import { amounts } from "@/shop/domain/order";
import { formatEur } from "@/shop/domain/money";
import { AccountHeader, Notice } from "@/components/shop/account-header";
import { ActionForm } from "@/components/shop/form";
import { StatusPill } from "@/components/shop/order-bits";
import { cancelBookingAction, resendVerifyAction } from "./actions";
import { pageDeps, requirePageUser } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { isLocale, lp } from "@/lib/i18n";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function Account({ params, searchParams }: PageProps<"/[lang]/compte">) {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  const user = await requirePageUser(l, lp(l, "/compte"));
  const t = shopText(l);
  const d = await pageDeps();
  const [list, upcoming, quoter] = await Promise.all([myOrders(d, user), myUpcomingBookings(d, user), l === "fr" ? quoterOf(d, user) : null]);
  const verified = (await searchParams).verifie;

  return (
    <>
      <AccountHeader l={l} user={user} title={t.orders.title} current="orders" quoter={Boolean(quoter)} />
      <div className="space-y-3">
        {(await searchParams).rdv === "1" && <Notice tone="ok">{t.book.booked}</Notice>}
        {verified === "1" && <Notice tone="ok">{t.verify.done}</Notice>}
        {verified === "0" && <Notice tone="warn">{t.verify.failed}</Notice>}
        {!user.emailVerifiedAt && (
          <Notice tone="warn">
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <span>{t.verify.banner}</span>
              <ActionForm action={resendVerifyAction.bind(null, l)} submit={t.verify.resend} tone="ghost" className="[&>div]:mt-0" />
            </div>
          </Notice>
        )}
      </div>

      {upcoming.length > 0 && (
        <section className="mt-8">
          <h2 className="t-label text-muted">{t.book.mine}</h2>
          <ul className="mt-3 space-y-2">
            {upcoming.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] bg-chalk px-5 py-4">
                <div>
                  <p className="font-medium first-letter:uppercase">{formatSlot(b.startsAt, l)}</p>
                  <p className="t-label mt-1 text-muted">
                    {formatLabel(b.format, l)} · {(l === "en" ? b.offerNameEn : b.offerNameFr) ?? t.book.aboutFree}
                    {b.launch && ` · ${t.book.launch}`}
                  </p>
                </div>
                <ActionForm action={cancelBookingAction.bind(null, l, b.id)} submit={t.book.cancel} tone="ghost" confirm={t.book.cancelConfirm} className="[&>div]:mt-0" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {list.length === 0 ? (
        <div className="mt-10 rounded-[6px] border border-dashed border-rule px-6 py-14 text-center">
          <p className="text-muted">{t.orders.empty}</p>
          <Link href={lp(l, "/commander")} className="mt-5 inline-flex min-h-12 items-center rounded-full bg-signal px-6 font-medium">
            {t.orders.start}
          </Link>
        </div>
      ) : (
        <ul className="mt-8 border-t border-rule">
          {list.map((o) => {
            const a = amounts(o);
            return (
              <li key={o.id} className="border-b border-rule">
                <Link href={lp(l, `/compte/commandes/${o.id}`)} className="group grid grid-cols-12 items-center gap-x-4 gap-y-2 py-5">
                  <span className="col-span-12 sm:col-span-5">
                    <span className="t-h3 block transition-transform duration-500 ease-[var(--ease-out)] group-hover:translate-x-1">{o.projectName}</span>
                    <span className="t-label mt-1 block text-muted">
                      {o.number} · {l === "en" ? o.offerNameEn : o.offerNameFr}
                    </span>
                  </span>
                  <span className="col-span-7 sm:col-span-4">
                    <StatusPill status={o.status} l={l} />
                  </span>
                  <span className="col-span-5 text-right tabular-nums sm:col-span-3">{a ? formatEur(a.total, l) : "—"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
