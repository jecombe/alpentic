import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountHeader } from "@/components/shop/account-header";
import { Field } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { loginAction } from "../actions";
import { getUser, safeNext } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { isLocale, lp } from "@/lib/i18n";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function Login({ params, searchParams }: PageProps<"/[lang]/compte/connexion">) {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  const sp = await searchParams;
  const next = safeNext(sp.suite, lp(l, "/compte"));
  if (await getUser()) redirect(next);
  const t = shopText(l);
  const q = `?suite=${encodeURIComponent(next)}`;
  return (
    <>
      <AccountHeader l={l} user={null} title={t.login.title} intro={t.login.intro} />
      <div className="max-w-md">
        <ActionForm action={loginAction.bind(null, l, next)} submit={t.login.submit} className="space-y-5">
          <Field label={t.login.email} name="email" type="email" autoComplete="email" required />
          <Field label={t.login.password} name="password" type="password" autoComplete="current-password" required />
        </ActionForm>
        <p className="mt-6 text-[0.95rem]">
          <Link href={lp(l, "/compte/mot-de-passe")} className="link-u">
            {t.login.forgot}
          </Link>
        </p>
        <p className="mt-10 border-t border-rule pt-5 text-[0.95rem] text-muted">
          {t.login.noAccount}{" "}
          <Link href={`${lp(l, "/compte/inscription")}${q}`} className="link-u text-ink">
            {t.login.signup}
          </Link>
        </p>
      </div>
    </>
  );
}
