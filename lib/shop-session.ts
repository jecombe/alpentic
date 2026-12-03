import "server-only";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { currentUser } from "@/shop/application/auth";
import type { Session } from "@/shop/application/auth";
import { isAdmin, type User } from "@/shop/domain/user";
import { shop } from "@/shop/container";
import { lp, type Locale } from "@/lib/i18n";

// Adaptateur entrant : relie la requête HTTP (cookie, IP) aux cas d'usage de shop/.

const COOKIE = "alp_session";

// Dépendances pour une page : la base n'est jamais lue pendant le build, seulement à la requête
export async function pageDeps() {
  await connection();
  return shop();
}

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}

export async function getUser(): Promise<User | null> {
  const token = await sessionToken();
  if (!token) return null;
  return currentUser(await pageDeps(), token);
}

// Pages privées : renvoie vers la connexion, puis ramène ici
export async function requirePageUser(locale: Locale, next: string): Promise<User> {
  const user = await getUser();
  if (!user) redirect(`${lp(locale, "/compte/connexion")}?suite=${encodeURIComponent(next)}`);
  return user;
}

export async function requirePageAdmin(): Promise<User> {
  const user = await getUser();
  if (!user) redirect(`/compte/connexion?suite=${encodeURIComponent("/admin")}`);
  if (!isAdmin(user)) redirect("/compte");
  return user;
}

export async function setSessionCookie(s: Session) {
  (await cookies()).set(COOKIE, s.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: s.expiresAt,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(COOKIE);
}

// IP du visiteur, transmise par Caddy
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "inconnue";
}

// N'accepte qu'un chemin interne comme destination après connexion (pas de redirection ouverte)
export function safeNext(next: unknown, fallback: string): string {
  return typeof next === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(next) ? next : fallback;
}
