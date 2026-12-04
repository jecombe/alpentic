import Link from "next/link";
import { catalog } from "@/shop/application/orders";
import { formatEur } from "@/shop/domain/money";
import { pageDeps } from "@/lib/shop-session";
import { lp, type Locale } from "@/lib/i18n";

// Bandeau de l'offre de lancement, lu en direct : il disparaît tout seul à la fin de l'offre
// ou quand les places sont prises. À placer dans un <Suspense fallback={null}>.

const T = {
  fr: {
    badge: "Offre de lancement",
    places: (n: number) => (n > 1 ? `plus que ${n} places` : "dernière place"),
    until: (d: string) => `jusqu'au ${d}`,
    usual: "tarif habituel",
    from: "dès",
    cta: "En profiter",
    auto: (pct: number) => `Automatisations : −${pct} % sur le devis`,
    book: "Réserver un appel",
    note: "Pour mes premiers clients, en échange d'un avis Google et du droit de montrer le site dans mes projets.",
  },
  en: {
    badge: "Launch offer",
    places: (n: number) => (n > 1 ? `${n} spots left` : "last spot"),
    until: (d: string) => `until ${d}`,
    usual: "usual price",
    from: "from",
    cta: "Claim it",
    auto: (pct: number) => `Automations: −${pct}% on the quote`,
    book: "Book a call",
    note: "For my first clients, in exchange for a Google review and permission to show the website in my portfolio.",
  },
};

// `compact` : seulement le badge, les places, la date et la contrepartie (les prix sont déjà sur la page)
export async function LaunchBanner({ locale, tone = "light", compact = false }: { locale: Locale; tone?: "light" | "dark"; compact?: boolean }) {
  let data, auto;
  try {
    const d = await pageDeps();
    [data, auto] = await Promise.all([catalog(d, "web"), catalog(d, "automation")]);
  } catch {
    return null; // base indisponible : on n'affiche rien plutôt qu'une erreur
  }
  const offers = data.offers.filter((o) => o.launch);
  if (!data.launch.active || !offers.length || !data.ordersOpen) return null;
  const t = T[locale];
  // Réduction des automatisations, en pourcentage (même pour toutes : on affiche la plus forte)
  const autoPct = Math.max(0, ...(auto?.offers ?? []).filter((o) => o.launch).map((o) => Math.round((1 - o.totalCents / o.normalTotalCents) * 100)));
  const date = data.launch.endsOn
    ? new Date(`${data.launch.endsOn}T12:00:00`).toLocaleDateString(locale === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric" })
    : null;
  const dark = tone === "dark";
  return (
    <aside className={`rounded-[10px] p-5 sm:p-6 ${dark ? "bg-chalk/10 text-chalk ring-1 ring-chalk/15 backdrop-blur-md" : "bg-ink text-chalk"}`}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="t-label rounded-full bg-signal px-3 py-1 text-ink">{t.badge}</span>
        <span className="t-label text-chalk/70">
          {[data.launch.remaining !== null ? t.places(data.launch.remaining) : null, date ? t.until(date) : null].filter(Boolean).join(" · ")}
        </span>
      </p>
      {compact ? (
        <p className="mt-3 max-w-2xl text-[0.9rem] text-chalk/75">{t.note}</p>
      ) : (
        <>
          <ul className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-3">
            {offers.map((o) => (
              <li key={o.id}>
                <Link href={`${lp(locale, "/commander")}?offre=${o.slug}`} className="group block">
                  <p className="text-[0.95rem] text-chalk/80 underline-offset-4 group-hover:underline">{locale === "en" ? o.nameEn : o.nameFr}</p>
                  <p className="mt-1 tabular-nums">
                    {o.quoteOnly && <span className="t-label mr-1.5 text-chalk/60">{t.from}</span>}
                    <span className="font-serif text-[1.9rem] leading-none text-signal">{formatEur(o.totalCents, locale)}</span>
                  </p>
                  <p className="t-label mt-1 text-chalk/55">
                    {t.usual} {formatEur(o.normalTotalCents, locale)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {autoPct > 0 && (
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.95rem]">
              <span className="text-signal">{t.auto(autoPct)}</span>
              <Link href={`${lp(locale, "/commander/rendez-vous")}`} className="link-u text-chalk/85">
                {t.book}
              </Link>
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-chalk/15 pt-4">
            <Link href={lp(locale, "/commander")} className="btn-amber">
              {t.cta}
            </Link>
            <p className="max-w-md text-[0.85rem] text-chalk/65">{t.note}</p>
          </div>
        </>
      )}
    </aside>
  );
}
