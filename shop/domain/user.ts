import { ShopError } from "./errors.ts";

export type Locale = "fr" | "en";
export type CustomerKind = "pro" | "particulier";
export type Role = "client" | "admin";

export type User = {
  id: string;
  email: string;
  name: string;
  kind: CustomerKind;
  company: string | null;
  siret: string | null;
  vatNumber: string | null;
  phone: string | null;
  address: string | null;
  locale: Locale;
  role: Role;
  emailVerifiedAt: Date | null;
  stripeCustomerId: string | null;
  createdAt: Date;
};

export type Profile = Pick<User, "name" | "kind" | "company" | "siret" | "vatNumber" | "phone" | "address" | "locale">;

export const MIN_PASSWORD = 10;
export const SESSION_DAYS = 30;

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

export function assertEmail(email: string): string {
  const e = normalizeEmail(email);
  if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ShopError("invalid_email", "email");
  return e;
}

export function assertPassword(password: string) {
  if (password.length < MIN_PASSWORD || password.length > 200) throw new ShopError("weak_password", "password");
}

const clean = (s: string | null | undefined, max: number) => {
  const t = (s ?? "").trim().slice(0, max);
  return t ? t : null;
};

// Nettoie et valide un profil. Un particulier n'a ni raison sociale, ni SIRET, ni TVA.
export function normalizeProfile(p: Partial<Profile> & { name: string; kind: CustomerKind; locale: Locale }): Profile {
  const name = clean(p.name, 120);
  if (!name) throw new ShopError("name_required", "name");
  const pro = p.kind === "pro";
  const company = pro ? clean(p.company, 160) : null;
  if (pro && !company) throw new ShopError("company_required", "company");
  const siret = pro ? clean(p.siret?.replace(/\s/g, ""), 14) : null;
  if (siret && !/^\d{14}$/.test(siret)) throw new ShopError("invalid_siret", "siret");
  return {
    name,
    kind: p.kind === "pro" ? "pro" : "particulier",
    company,
    siret,
    vatNumber: pro ? clean(p.vatNumber?.replace(/\s/g, "").toUpperCase(), 20) : null,
    phone: clean(p.phone, 40),
    address: clean(p.address, 300),
    locale: p.locale === "en" ? "en" : "fr",
  };
}

export const isAdmin = (u: Pick<User, "role" | "emailVerifiedAt">) => u.role === "admin" && u.emailVerifiedAt !== null;
