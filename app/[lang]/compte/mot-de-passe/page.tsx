import { AccountHeader } from "@/components/shop/account-header";
import { Field } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { requestResetAction, resetAction } from "../actions";
import { shopText } from "@/lib/shop-i18n";
import { isLocale } from "@/lib/i18n";

// Lit l'adresse (?t=) : rendu à la requête
export const instant = false;

// Sans jeton : demande du lien. Avec ?t= (lien reçu par e-mail) : choix du nouveau mot de passe.

export default async function Password({ params, searchParams }: PageProps<"/[lang]/compte/mot-de-passe">) {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  const t = shopText(l);
  const token = (await searchParams).t;
  if (typeof token === "string" && token) {
    return (
      <>
        <AccountHeader l={l} user={null} title={t.reset.newTitle} />
        <ActionForm action={resetAction.bind(null, l, token)} submit={t.reset.newSubmit} className="max-w-md space-y-5">
          <Field label={t.profile.next} name="password" type="password" autoComplete="new-password" minLength={10} required hint={t.signup.passwordHint} />
        </ActionForm>
      </>
    );
  }
  return (
    <>
      <AccountHeader l={l} user={null} title={t.reset.title} intro={t.reset.intro} />
      <ActionForm action={requestResetAction.bind(null, l)} submit={t.reset.submit} className="max-w-md space-y-5">
        <Field label={t.login.email} name="email" type="email" autoComplete="email" required />
      </ActionForm>
    </>
  );
}
