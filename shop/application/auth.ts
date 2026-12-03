import { ShopError } from "../domain/errors.ts";
import { assertEmail, assertPassword, isAdmin, normalizeProfile, SESSION_DAYS, type CustomerKind, type Locale, type User } from "../domain/user.ts";
import type { Deps } from "../ports/index.ts";
import { resetPasswordMail, verifyEmailMail } from "./notifications.ts";

export type Session = { user: User; token: string; expiresAt: Date };

async function openSession(d: Deps, user: User): Promise<Session> {
  const { token, hash } = d.tokens.generate();
  const expiresAt = new Date(d.clock.now().getTime() + SESSION_DAYS * 864e5);
  await d.repos.sessions.create(hash, user.id, expiresAt);
  return { user, token, expiresAt };
}

async function sendVerification(d: Deps, user: User) {
  const { token, hash } = d.tokens.generate();
  await d.repos.emailTokens.create(hash, user.id, "verify", new Date(d.clock.now().getTime() + 72 * 36e5));
  await d.mailer.send(verifyEmailMail(user.email, user.name, `${d.config.baseUrl}/api/compte/verifier?t=${token}`, user.locale));
}

export type SignupInput = {
  email: string;
  password: string;
  name: string;
  kind: CustomerKind;
  company?: string | null;
  siret?: string | null;
  phone?: string | null;
  locale: Locale;
};

export async function signup(d: Deps, input: SignupInput): Promise<Session> {
  const email = assertEmail(input.email);
  assertPassword(input.password);
  const profile = normalizeProfile({ ...input, vatNumber: null, address: null });
  const user = await d.repos.users.create({ ...profile, email, passwordHash: await d.hasher.hash(input.password) });
  if (!user) throw new ShopError("email_taken", "email");
  await d.repos.audit.record({ actorId: user.id, orderId: null, action: "user.signup" });
  await sendVerification(d, user);
  return openSession(d, user);
}

// Hachage factice : une adresse inconnue prend autant de temps qu'un mauvais mot de passe
let dummy: Promise<string> | null = null;

export async function login(d: Deps, input: { email: string; password: string; ip: string }): Promise<Session> {
  const email = input.email.trim().toLowerCase();
  const keys = [`login:email:${email}`, `login:ip:${input.ip}`];
  if (!keys.every((k) => d.limiter.hit(k))) throw new ShopError("too_many_attempts");
  const found = await d.repos.users.byEmail(email);
  if (!found) {
    dummy ??= d.hasher.hash("mot-de-passe-factice");
    await d.hasher.verify(input.password, await dummy);
    throw new ShopError("bad_credentials");
  }
  if (!(await d.hasher.verify(input.password, found.passwordHash))) throw new ShopError("bad_credentials");
  d.limiter.reset(keys[0]!);
  const { passwordHash: _, ...user } = found;
  return openSession(d, user);
}

export async function logout(d: Deps, token: string) {
  await d.repos.sessions.delete(d.tokens.hash(token));
}

export async function currentUser(d: Deps, token: string | undefined | null): Promise<User | null> {
  if (!token) return null;
  return d.repos.sessions.userByToken(d.tokens.hash(token), d.clock.now());
}

export function requireUser(user: User | null): User {
  if (!user) throw new ShopError("unauthenticated");
  return user;
}

export function requireAdmin(user: User | null): User {
  const u = requireUser(user);
  if (!isAdmin(u)) throw new ShopError("forbidden");
  return u;
}

export async function resendVerification(d: Deps, user: User) {
  if (user.emailVerifiedAt) return;
  if (!d.limiter.hit(`verify:${user.id}`)) throw new ShopError("too_many_attempts");
  await sendVerification(d, user);
}

// Confirme l'adresse. Les adresses de ADMIN_EMAILS deviennent administratrices à ce moment-là.
export async function verifyEmail(d: Deps, token: string): Promise<User> {
  const userId = await d.repos.emailTokens.consume(d.tokens.hash(token), "verify", d.clock.now());
  if (!userId) throw new ShopError("invalid_token");
  await d.repos.users.markVerified(userId, d.clock.now());
  const user = await d.repos.users.byId(userId);
  if (!user) throw new ShopError("invalid_token");
  if (d.config.adminEmails.includes(user.email.toLowerCase()) && user.role !== "admin") {
    await d.repos.users.setRole(userId, "admin");
    await d.repos.audit.record({ actorId: userId, orderId: null, action: "user.promoted_admin" });
    return { ...user, role: "admin" };
  }
  return user;
}

// Répond toujours de la même façon : on ne révèle pas si une adresse a un compte
export async function requestPasswordReset(d: Deps, emailInput: string, ip: string) {
  const email = emailInput.trim().toLowerCase();
  if (!d.limiter.hit(`reset:${email}`) || !d.limiter.hit(`reset:ip:${ip}`)) return;
  const user = await d.repos.users.byEmail(email);
  if (!user) return;
  const { token, hash } = d.tokens.generate();
  await d.repos.emailTokens.create(hash, user.id, "reset", new Date(d.clock.now().getTime() + 36e5));
  const prefix = user.locale === "en" ? "/en" : "";
  await d.mailer.send(resetPasswordMail(user.email, user.name, `${d.config.baseUrl}${prefix}/compte/mot-de-passe?t=${token}`, user.locale));
}

// Nouveau mot de passe : toutes les sessions sont fermées, puis une nouvelle est ouverte
export async function resetPassword(d: Deps, token: string, password: string): Promise<Session> {
  assertPassword(password);
  const userId = await d.repos.emailTokens.consume(d.tokens.hash(token), "reset", d.clock.now());
  if (!userId) throw new ShopError("invalid_token");
  await d.repos.users.setPasswordHash(userId, await d.hasher.hash(password));
  await d.repos.sessions.deleteForUser(userId);
  // Recevoir le lien prouve aussi l'adresse
  await d.repos.users.markVerified(userId, d.clock.now());
  const user = await d.repos.users.byId(userId);
  if (!user) throw new ShopError("invalid_token");
  await d.repos.audit.record({ actorId: userId, orderId: null, action: "user.password_reset" });
  return openSession(d, user);
}

export async function changePassword(d: Deps, user: User, current: string, next: string): Promise<Session> {
  const found = await d.repos.users.byEmail(user.email);
  if (!found || !(await d.hasher.verify(current, found.passwordHash))) throw new ShopError("bad_credentials", "current");
  assertPassword(next);
  await d.repos.users.setPasswordHash(user.id, await d.hasher.hash(next));
  await d.repos.sessions.deleteForUser(user.id);
  return openSession(d, user);
}
