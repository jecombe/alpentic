import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/shop/account-header";
import { requirePageAdmin } from "@/lib/shop-session";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

// Dépend de la session : rendu à la requête
export const instant = false;

// L'admin n'existe qu'en français, sous /admin

export default async function AdminLayout({ children, params }: LayoutProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (lang !== "fr") notFound();
  return (
    <main className="min-h-svh px-[var(--gutter)] pb-[var(--section)] pt-32 sm:pt-40">
      <div className="mx-auto max-w-6xl">
        <p className="t-label text-muted">Admin</p>
        <nav aria-label="Admin" className="mt-4 flex flex-wrap gap-1 border-b border-rule pb-3 text-[0.95rem]">
          {[
            ["/admin", "Commandes"],
            ["/admin/devis", "Nouveau devis"],
            ["/admin/rendez-vous", "Rendez-vous"],
            ["/admin/offres", "Offres et prix"],
            ["/admin/clients", "Clients"],
            ["/admin/reglages", "Réglages"],
            ["/compte", "Mon espace"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-paper-2">
              {label}
            </Link>
          ))}
        </nav>
        <Suspense fallback={<Loading l="fr" />}>
          <Guard>{children}</Guard>
        </Suspense>
      </div>
    </main>
  );
}

async function Guard({ children }: { children: React.ReactNode }) {
  await requirePageAdmin();
  return <div className="pt-10">{children}</div>;
}
