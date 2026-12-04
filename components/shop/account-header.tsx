import Link from "next/link";
import { isAdmin, type User } from "@/shop/domain/user";
import { logoutAction } from "@/app/[lang]/compte/actions";
import { shopText } from "@/lib/shop-i18n";
import { lp, type Locale } from "@/lib/i18n";

// En-tête des pages de l'espace client : titre, et menu du compte si l'on est connecté
export function AccountHeader({
  l,
  user,
  title,
  intro,
  current,
  quoter,
}: {
  l: Locale;
  user: User | null;
  title: string;
  intro?: string;
  current?: "orders" | "profile" | "order" | "quotes";
  // Commercial autorisé à faire des devis : lien vers sa page Devis
  quoter?: boolean;
}) {
  const t = shopText(l);
  const links = [
    { key: "orders", href: "/compte", label: t.nav.orders },
    { key: "order", href: "/commander", label: t.nav.order },
    { key: "profile", href: "/compte/profil", label: t.nav.profile },
  ] as const;
  return (
    <header className="mb-10 sm:mb-14">
      <p className="t-label text-muted">{t.area}</p>
      <h1 className="t-h2 mt-4">{title}</h1>
      {intro && <p className="mt-5 max-w-xl text-lg text-muted">{intro}</p>}
      {user && (
        <nav aria-label={t.area} className="mt-8 flex flex-wrap items-center gap-x-1 gap-y-2 border-t border-rule pt-3 text-[0.95rem]">
          {links.map((k) => (
            <Link
              key={k.key}
              href={lp(l, k.href)}
              aria-current={current === k.key ? "page" : undefined}
              className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-paper-2 aria-[current=page]:bg-ink aria-[current=page]:text-chalk"
            >
              {k.label}
            </Link>
          ))}
          {quoter && (
            <Link
              href="/compte/devis"
              aria-current={current === "quotes" ? "page" : undefined}
              className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-paper-2 aria-[current=page]:bg-ink aria-[current=page]:text-chalk"
            >
              Devis
            </Link>
          )}
          {isAdmin(user) && (
            <Link href="/admin" className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-paper-2">
              {t.nav.admin}
            </Link>
          )}
          <form action={logoutAction.bind(null, l)} className="ml-auto">
            <button className="rounded-full px-3.5 py-1.5 text-muted transition-colors hover:bg-paper-2 hover:text-ink">{t.nav.logout}</button>
          </form>
        </nav>
      )}
    </header>
  );
}

export function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "ok" | "warn" }) {
  const c = { info: "bg-paper-2", ok: "bg-[#dcefe2]", warn: "bg-[#fbe9c8]" }[tone];
  return <div className={`rounded-[6px] px-4 py-3 text-[0.97rem] ${c}`}>{children}</div>;
}

export function Loading({ l }: { l: Locale }) {
  return <p className="t-label py-24 text-muted">{shopText(l).loading}</p>;
}
