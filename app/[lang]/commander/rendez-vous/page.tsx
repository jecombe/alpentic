import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { bookingOptions } from "@/shop/application/bookings";
import { formatEur } from "@/shop/domain/money";
import { AccountHeader, Loading } from "@/components/shop/account-header";
import { Field, Radio, Select, TextArea } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { SlotPicker } from "@/components/shop/slot-picker";
import { LaunchBanner } from "@/components/launch-banner";
import { bookCallAction } from "../../compte/actions";
import { getUser, pageDeps } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { isLocale, lp, type Locale } from "@/lib/i18n";

// Dépend de la session : rendu à la requête
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/[lang]/commander/rendez-vous">): Promise<Metadata> {
  const { lang } = await params;
  return { title: shopText(isLocale(lang) ? lang : "fr").book.title, robots: { index: false, follow: true } };
}

export default async function BookingPage({ params, searchParams }: PageProps<"/[lang]/commander/rendez-vous">) {
  const { lang } = await params;
  const l: Locale = isLocale(lang) ? lang : "fr";
  return (
    <main className="min-h-svh px-[var(--gutter)] pb-[var(--section)] pt-32 sm:pt-40">
      <div className="mx-auto max-w-5xl">
        <Suspense fallback={<Loading l={l} />}>
          <Content l={l} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Content({ l, searchParams }: { l: Locale; searchParams: PageProps<"/[lang]/commander/rendez-vous">["searchParams"] }) {
  const t = shopText(l);
  const b = t.book;
  const [user, opts, sp] = await Promise.all([getUser(), pageDeps().then(bookingOptions), searchParams]);
  const chosen = typeof sp.offre === "string" ? sp.offre : "";
  const here = `${lp(l, "/commander/rendez-vous")}${chosen ? `?offre=${chosen}` : ""}`;

  return (
    <>
      <AccountHeader l={l} user={user} title={b.title} intro={b.intro} current="order" />
      <div className="mb-8">
        <LaunchBanner locale={l} compact />
      </div>
      {!user ? (
        <div className="max-w-2xl rounded-[6px] bg-chalk p-6 sm:p-8">
          <p>{b.loginFirst}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`${lp(l, "/compte/inscription")}?suite=${encodeURIComponent(here)}`} className="inline-flex min-h-12 items-center rounded-full bg-ink px-6 font-medium text-chalk">
              {t.login.signup}
            </Link>
            <Link href={`${lp(l, "/compte/connexion")}?suite=${encodeURIComponent(here)}`} className="inline-flex min-h-12 items-center rounded-full px-6 font-medium ring-1 ring-rule">
              {t.login.submit}
            </Link>
          </div>
        </div>
      ) : opts.slots.length === 0 ? (
        <p className="rounded-[6px] bg-chalk p-6">{b.noSlot}</p>
      ) : (
        <ActionForm action={bookCallAction.bind(null, l)} submit={b.submit} tone="signal" className="max-w-3xl space-y-7">
          <Select
            label={b.about}
            name="offerSlug"
            defaultValue={chosen}
            options={[
              ["", b.aboutFree],
              ...opts.offers.map((o): [string, string] => [o.slug, `${l === "en" ? o.nameEn : o.nameFr} · ${l === "en" ? "from" : "dès"} ${formatEur(o.totalCents, l)}${o.launch ? ` · −${Math.round((1 - o.totalCents / o.normalTotalCents) * 100)} % (${l === "en" ? "launch offer" : "offre de lancement"})` : ""}`]),
            ]}
          />
          <fieldset>
            <legend className="t-label">{b.format}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(["video", "phone", "meeting"] as const).map((f, i) => (
                <Radio key={f} name="format" value={f} defaultChecked={i === 0}>
                  {b.formats[f]}
                </Radio>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="t-label">{b.slot}</legend>
            <div className="mt-2">
              <SlotPicker locale={l} hint={`${b.slotHint} · ${opts.slotMinutes} min`} slots={opts.slots.map((s) => ({ iso: s.startsAt.toISOString(), day: s.day, time: s.time }))} />
            </div>
          </fieldset>
          <TextArea label={b.topic} name="topic" placeholder={b.topicPlaceholder} maxLength={2000} className="[&_textarea]:min-h-24" />
          <Field label={t.place.phone} name="phone" type="tel" autoComplete="tel" defaultValue={user.phone ?? ""} />
        </ActionForm>
      )}
    </>
  );
}
