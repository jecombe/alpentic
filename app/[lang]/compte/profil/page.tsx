import { AccountHeader } from "@/components/shop/account-header";
import { Field, Radio, Select } from "@/components/shop/fields";
import { ActionForm } from "@/components/shop/form";
import { passwordAction, profileAction } from "../actions";
import { requirePageUser } from "@/lib/shop-session";
import { shopText } from "@/lib/shop-i18n";
import { isLocale, lp } from "@/lib/i18n";

// Dépend de la session : rendu à la requête
export const instant = false;

export default async function ProfilePage({ params }: PageProps<"/[lang]/compte/profil">) {
  const { lang } = await params;
  const l = isLocale(lang) ? lang : "fr";
  const user = await requirePageUser(l, lp(l, "/compte/profil"));
  const t = shopText(l);
  const p = t.profile;

  return (
    <>
      <AccountHeader l={l} user={user} title={p.title} current="profile" />
      <div className="grid gap-x-[var(--gutter)] gap-y-14 md:grid-cols-12">
        <ActionForm action={profileAction.bind(null, l)} submit={p.save} className="space-y-5 md:col-span-7">
          <fieldset>
            <legend className="t-label">{t.signup.kind}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Radio name="kind" value="pro" defaultChecked={user.kind === "pro"}>
                {t.signup.pro}
              </Radio>
              <Radio name="kind" value="particulier" defaultChecked={user.kind === "particulier"}>
                {t.signup.particulier}
              </Radio>
            </div>
          </fieldset>
          <Field label={t.signup.name} name="name" defaultValue={user.name} autoComplete="name" required />
          <div className="grid gap-5 sm:grid-cols-2 [form:has(input[value=particulier]:checked)_&]:hidden">
            <Field label={t.signup.company} name="company" defaultValue={user.company ?? ""} autoComplete="organization" />
            <Field label={t.signup.siret} name="siret" defaultValue={user.siret ?? ""} inputMode="numeric" />
            <Field label={p.vat} name="vatNumber" defaultValue={user.vatNumber ?? ""} />
          </div>
          <Field label={t.login.email} name="email-readonly" defaultValue={user.email} disabled />
          <Field label={t.signup.phone} name="phone" type="tel" defaultValue={user.phone ?? ""} autoComplete="tel" />
          <Field label={p.address} name="address" defaultValue={user.address ?? ""} autoComplete="street-address" />
          <Select label={p.language} name="locale" defaultValue={user.locale} options={[["fr", "Français"], ["en", "English"]]} />
        </ActionForm>

        <section className="md:col-span-5">
          <h2 className="t-h3">{p.passwordTitle}</h2>
          <ActionForm action={passwordAction.bind(null, l)} submit={p.change} className="mt-6 space-y-5" tone="ghost">
            <Field label={p.current} name="current" type="password" autoComplete="current-password" required />
            <Field label={p.next} name="next" type="password" autoComplete="new-password" minLength={10} required hint={t.signup.passwordHint} />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
