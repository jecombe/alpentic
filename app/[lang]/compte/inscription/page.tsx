import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountHeader } from "@/components/shop/account-header";
import { Field, Radio } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { signupAction } from "../actions";
import { getUser, safeNext } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { isLocale, lp } from "@/lib/i18n";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function Signup({ params, searchParams }: PageProps<"/[lang]/compte/inscription">) {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  const next = safeNext((await searchParams).suite, lp(l, "/compte"));
  if (await getUser()) redirect(next);
  const t = shopText(l);
  return (
    <>
      <AccountHeader l={l} user={null} title={t.signup.title} intro={t.signup.intro} />
      <div className="max-w-xl">
        <ActionForm action={signupAction.bind(null, l, next)} submit={t.signup.submit} className="space-y-5">
          <fieldset>
            <legend className="t-label">{t.signup.kind}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Radio name="kind" value="pro" defaultChecked>
                {t.signup.pro}
              </Radio>
              <Radio name="kind" value="particulier">
                {t.signup.particulier}
              </Radio>
            </div>
          </fieldset>
          <Field label={t.signup.name} name="name" autoComplete="name" required />
          {/* Masqués pour un particulier (CSS : la case « particulier » cochée les cache) */}
          <div className="grid gap-5 sm:grid-cols-2 [form:has(input[value=particulier]:checked)_&]:hidden">
            <Field label={t.signup.company} name="company" autoComplete="organization" />
            <Field label={t.signup.siret} name="siret" inputMode="numeric" />
          </div>
          <Field label={t.login.email} name="email" type="email" autoComplete="email" required />
          <Field label={t.signup.phone} name="phone" type="tel" autoComplete="tel" />
          <Field label={t.login.password} name="password" type="password" autoComplete="new-password" minLength={10} required hint={t.signup.passwordHint} />
        </ActionForm>
        <p className="mt-10 border-t border-rule pt-5 text-[0.95rem] text-muted">
          {t.signup.hasAccount}{" "}
          <Link href={`${lp(l, "/compte/connexion")}?suite=${encodeURIComponent(next)}`} className="link-u text-ink">
            {t.login.submit}
          </Link>
        </p>
      </div>
    </>
  );
}
