import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/shop/account-header";
import { isLocale } from "@/lib/i18n";

export async function generateMetadata({ params }: LayoutProps<"/[lang]/compte">): Promise<Metadata> {
  const { lang } = await params;
  return { title: lang === "en" ? "Customer area" : "Espace client", robots: { index: false, follow: false } };
}

// Dépend de la session : rendu à la requête
export const instant = false;

// Tout l'espace client dépend de la session : rendu à la demande, derrière une limite Suspense

export default async function AccountLayout({ children, params }: LayoutProps<"/[lang]/compte">) {
  const { lang } = await params;
  return (
    <main className="min-h-svh px-[var(--gutter)] pb-[var(--section)] pt-32 sm:pt-40">
      <div className="mx-auto max-w-5xl">
        <Suspense fallback={<Loading l={isLocale(lang) ? lang : "fr"} />}>{children}</Suspense>
      </div>
    </main>
  );
}
