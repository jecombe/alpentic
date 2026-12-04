import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { catalog, type CatalogEntry } from "@/shop/application/orders";
import { formatEur } from "@/shop/domain/money";
import { SiteTimeline } from "@/components/diagrams";
import { RecurringCosts } from "@/components/ui";
import { contentFor } from "@/lib/content";
import { LaunchBanner } from "@/components/launch-banner";
import { OfferPanel, OfferSwitcher, OfferTabsProvider } from "@/components/offer-tabs";
import { AccountHeader, Loading, Notice } from "@/components/shop/account-header";
import { Check, Field, Radio, TextArea } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { placeOrderAction } from "../compte/actions";
import { getUser, pageDeps } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { alternates, isLocale, lp, type Locale } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/commander">): Promise<Metadata> {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  return { title: shopText(l).place.title, alternates: alternates("/commander", l) };
}

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function OrderPage({ params, searchParams }: PageProps<"/[lang]/commander">) {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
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

async function Content({ l, searchParams }: { l: Locale; searchParams: PageProps<"/[lang]/commander">["searchParams"] }) {
  const t = shopText(l);
  const p = t.place;
  const d = await pageDeps();
  const [user, cat, auto, sp] = await Promise.all([getUser(), catalog(d, "web"), catalog(d, "automation"), searchParams]);
  const chosen = cat.offers.find((o) => o.slug === sp.offre);
  const after = contentFor(l);

  return (
    <>
      <AccountHeader l={l} user={user} title={p.title} intro={p.intro} current="order" />
      {!cat.ordersOpen && <Notice tone="warn">{p.closed}</Notice>}

      {!chosen ? (
        <>
          <div className="mb-[var(--gutter)]">
            <LaunchBanner locale={l} compact />
          </div>
          {/* Le même choix que sur la page Offres : une automatisation ou un site web */}
          <OfferTabsProvider>
            <OfferSwitcher counts={{ ia: auto.offers.length, web: cat.offers.length }} labels={t.book.tabs} question={t.book.switchQuestion} />
            <OfferPanel id="ia">
              <ul className="mt-10 grid gap-[var(--gutter)] md:grid-cols-3">
                {auto.offers.map((o) => (
                  <li key={o.id}>
                    <OfferCard o={o} l={l} vat={cat.vatRate} href={cat.ordersOpen ? `${lp(l, "/commander/rendez-vous")}?offre=${o.slug}` : null} cta={t.book.start} />
                  </li>
                ))}
              </ul>
              <RecurringCosts block={after.iaAfter} className="mt-[var(--gutter)]" />
              <div className="mt-[var(--gutter)] flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-rule px-6 py-5">
                <p className="max-w-xl">{t.book.discovery}</p>
                <Link href={lp(l, "/commander/rendez-vous")} className="btn-amber">
                  {t.book.start}
                </Link>
              </div>
            </OfferPanel>
            <OfferPanel id="web">
              <ul className="mt-10 grid gap-[var(--gutter)] md:grid-cols-3">
                {cat.offers.map((o) => (
                  <li key={o.id}>
                    <OfferCard o={o} l={l} vat={cat.vatRate} href={cat.ordersOpen ? `${lp(l, "/commander")}?offre=${o.slug}` : null} />
                  </li>
                ))}
              </ul>
              <RecurringCosts block={after.webAfter} className="mt-[var(--gutter)]" />
              <section className="mt-16 border-t border-rule pt-4">
                <h2 className="t-label text-muted">{p.howTitle}</h2>
                <SiteTimeline locale={l} depositPct={cat.depositPct} className="mt-6" />
              </section>
            </OfferPanel>
          </OfferTabsProvider>
        </>
      ) : (
        <div className="grid gap-x-[var(--gutter)] gap-y-10 md:grid-cols-12">
          <aside className="md:col-span-4">
            <p className="t-label text-muted">{p.chosen}</p>
            <div className="mt-3">
              <OfferCard o={chosen} l={l} vat={cat.vatRate} href={null} />
            </div>
            <Link href={lp(l, "/commander")} className="link-u mt-4 inline-block text-[0.95rem]">
              ← {p.change}
            </Link>
          </aside>
          <div className="md:col-span-8">
            {!user ? (
              <div className="rounded-[6px] bg-chalk p-6 sm:p-8">
                <p>{p.loginFirst}</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    href={`${lp(l, "/compte/inscription")}?suite=${encodeURIComponent(`${lp(l, "/commander")}?offre=${chosen.slug}`)}`}
                    className="inline-flex min-h-12 items-center rounded-full bg-ink px-6 font-medium text-chalk"
                  >
                    {t.login.signup}
                  </Link>
                  <Link
                    href={`${lp(l, "/compte/connexion")}?suite=${encodeURIComponent(`${lp(l, "/commander")}?offre=${chosen.slug}`)}`}
                    className="inline-flex min-h-12 items-center rounded-full px-6 font-medium ring-1 ring-rule"
                  >
                    {t.login.submit}
                  </Link>
                </div>
              </div>
            ) : (
              <ActionForm action={placeOrderAction.bind(null, l, chosen.slug)} submit={chosen.quoteOnly ? p.submitQuote : p.submitPay} tone="signal" className="space-y-6">
                <Field label={p.projectName} name="projectName" placeholder={p.projectPlaceholder} required minLength={2} maxLength={120} />
                <TextArea label={p.brief} name="brief" placeholder={p.briefPlaceholder} maxLength={5000} />
                {chosen.optionsFr.length > 0 && (
                  <fieldset>
                    <legend className="t-label">{p.optionsTitle}</legend>
                    <div className="mt-2 grid gap-2">
                      {(l === "en" ? chosen.optionsEn : chosen.optionsFr).map((label, i) => (
                        <label key={label} className="flex cursor-pointer items-center gap-3 rounded-[6px] border border-rule bg-chalk px-4 py-3 text-[0.97rem] has-[:checked]:border-ink">
                          <input type="checkbox" name="option" value={i} className="accent-ink" />
                          <span className="flex-1">{label}</span>
                          {(chosen.optionsPriceCents[i] ?? 0) > 0 && <span className="tabular-nums text-muted">+{formatEur(chosen.optionsPriceCents[i]!, l)}</span>}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <fieldset>
                  <legend className="t-label">{p.domainTitle}</legend>
                  <div className="mt-2 grid gap-2">
                    <Radio name="domainMode" value="own" defaultChecked>
                      {p.own}
                    </Radio>
                    <Radio name="domainMode" value="buy">
                      {p.buy}
                    </Radio>
                    <Radio name="domainMode" value="later">
                      {p.later}
                    </Radio>
                  </div>
                  <Field label={p.domain} name="domain" placeholder={p.domainPlaceholder} autoCapitalize="none" className="mt-4 [form:has(input[value=later]:checked)_&]:hidden" />
                </fieldset>
                <Field label={p.phone} name="phone" type="tel" autoComplete="tel" defaultValue={user.phone ?? ""} />
                <p className="rounded-[6px] bg-paper-2 px-4 py-3 text-[0.95rem]">{p.contactNote}</p>
                <div className="space-y-3 border-t border-rule pt-5">
                  {user.kind === "particulier" && (
                    <Check name="waiveWithdrawal">
                      {p.waiver} <span className="block text-[0.85rem] text-muted">{p.waiverHint}</span>
                    </Check>
                  )}
                  <Check name="acceptTerms" required>
                    {p.terms}{" "}
                    <Link href={lp(l, "/cgv")} target="_blank" className="link-u">
                      {p.termsLink}
                    </Link>
                  </Check>
                </div>
              </ActionForm>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function OfferCard({ o, l, vat, href, cta }: { o: CatalogEntry; l: Locale; vat: number; href: string | null; cta?: string }) {
  const p = shopText(l).place;
  const name = l === "en" ? o.nameEn : o.nameFr;
  const body = (
    <>
      <p className="t-h3">{name}</p>
      <p className="mt-2 text-[0.97rem] text-muted">{l === "en" ? o.pitchEn : o.pitchFr}</p>
      {o.launch && <p className="t-label mt-5 self-start rounded-full bg-signal px-3 py-1 text-ink">{p.launchTag}</p>}
      <p className={`${o.launch ? "mt-3" : "mt-6"} tabular-nums`}>
        {o.quoteOnly && <span className="t-label mr-2 text-muted">{p.from}</span>}
        <span className="font-serif text-[2.2rem] leading-none">{formatEur(o.totalCents, l)}</span>
        {vat > 0 && <span className="t-label ml-1.5 text-muted">{shopText(l).order.ttc}</span>}
      </p>
      {o.launch && (
        <p className="t-label mt-1.5 text-muted">
          {p.usualPrice} {formatEur(o.normalTotalCents, l)}
        </p>
      )}
      <p className="t-label mt-2 text-muted">
        {o.quoteOnly ? p.quote : `${p.depositOf} ${o.depositPct} % · ${formatEur(o.depositCents, l)}`}
      </p>
      {o.hostingYearlyCents > 0 && (
        <p className="t-label mt-1 text-muted">
          {p.hostingThen} {formatEur(o.hostingYearlyCents, l)}
          {shopText(l).order.perYear}
        </p>
      )}
      <ul className="mt-5 space-y-1.5 border-t border-rule pt-4 text-[0.95rem]">
        {(l === "en" ? o.includesEn : o.includesFr).map((i) => (
          <li key={i}>— {i}</li>
        ))}
        {o.launch && (l === "en" ? o.launchPerkEn : o.launchPerkFr) && <li className="font-medium">★ {l === "en" ? o.launchPerkEn : o.launchPerkFr}</li>}
        {(l === "en" ? o.optionsEn : o.optionsFr).map((i, k) => (
          <li key={i} className="flex flex-wrap items-center gap-2 pt-1">
            <span>
              + {i}
              {(o.optionsPriceCents[k] ?? 0) > 0 && <span className="tabular-nums text-muted"> · {formatEur(o.optionsPriceCents[k]!, l)}</span>}
            </span>
            <span className="t-label rounded-full bg-signal px-2 py-0.5 text-ink">{p.optionTag}</span>
          </li>
        ))}
      </ul>
      {href && (
        <span className="mt-auto pt-6">
          <span className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[0.95rem] font-medium text-chalk transition-colors group-hover:bg-signal group-hover:text-ink">{cta ?? p.choose}</span>
        </span>
      )}
    </>
  );
  const cls = "group flex h-full flex-col rounded-[6px] bg-chalk p-6";
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
