import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as auth from "../../shop/application/auth.ts";
import { testDeps } from "../../shop/testing/memory.ts";

const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;
const pro = { email: "Jo@Chalet.fr", password: "motdepasse-solide", name: "Jo", kind: "pro" as const, company: "Chalet SAS", locale: "fr" as const };

describe("comptes", () => {
  it("inscrit, ouvre une session et envoie le lien de vérification", async () => {
    const t = testDeps();
    const s = await auth.signup(t.deps, pro);
    assert.equal(s.user.email, "jo@chalet.fr");
    assert.equal(s.user.role, "client");
    assert.equal(s.user.emailVerifiedAt, null);
    assert.equal((await auth.currentUser(t.deps, s.token))?.id, s.user.id);
    const mail = t.mailer.to("jo@chalet.fr")[0]!;
    assert.match(mail.text, /https:\/\/alpentic\.test\/api\/compte\/verifier\?t=tok1/);
    // Le mot de passe n'est jamais stocké en clair
    assert.equal(t.mem.state.users[0]!.passwordHash, "hashed:motdepasse-solide");
  });

  it("refuse une adresse déjà prise, sans tenir compte de la casse", async () => {
    const t = testDeps();
    await auth.signup(t.deps, pro);
    await assert.rejects(auth.signup(t.deps, { ...pro, email: "JO@chalet.fr" }), code("email_taken"));
  });

  it("refuse un mot de passe trop court et un pro sans entreprise", async () => {
    const t = testDeps();
    await assert.rejects(auth.signup(t.deps, { ...pro, password: "court" }), code("weak_password"));
    await assert.rejects(auth.signup(t.deps, { ...pro, company: "" }), code("company_required"));
    assert.equal(t.mem.state.users.length, 0);
  });

  it("connecte avec le bon mot de passe, refuse les autres avec le même message", async () => {
    const t = testDeps();
    await auth.signup(t.deps, pro);
    const s = await auth.login(t.deps, { email: " jo@CHALET.fr", password: pro.password, ip: "1.1.1.1" });
    assert.equal(s.user.email, "jo@chalet.fr");
    assert.equal("passwordHash" in s.user, false);
    await assert.rejects(auth.login(t.deps, { email: pro.email, password: "mauvais-mot-de-passe", ip: "1.1.1.1" }), code("bad_credentials"));
    await assert.rejects(auth.login(t.deps, { email: "inconnu@x.fr", password: "peu-importe-ici", ip: "1.1.1.1" }), code("bad_credentials"));
  });

  it("bloque après trop d'essais", async () => {
    const t = testDeps();
    await auth.signup(t.deps, pro);
    for (let i = 0; i < 5; i++) await assert.rejects(auth.login(t.deps, { email: pro.email, password: "mauvais-mot-de-passe", ip: "2.2.2.2" }));
    await assert.rejects(auth.login(t.deps, { email: pro.email, password: pro.password, ip: "2.2.2.2" }), code("too_many_attempts"));
  });

  it("une session expirée ou fermée ne connecte plus", async () => {
    const t = testDeps();
    const s = await auth.signup(t.deps, pro);
    await auth.logout(t.deps, s.token);
    assert.equal(await auth.currentUser(t.deps, s.token), null);
    const s2 = await auth.login(t.deps, { email: pro.email, password: pro.password, ip: "x" });
    t.clock.advance(31 * 864e5);
    assert.equal(await auth.currentUser(t.deps, s2.token), null);
    assert.equal(await auth.currentUser(t.deps, undefined), null);
  });

  it("vérifie l'adresse une seule fois, et promeut l'admin désigné", async () => {
    const t = testDeps();
    const client = await auth.signup(t.deps, pro);
    const verify = /t=(tok\d+)/.exec(t.mailer.to("jo@chalet.fr")[0]!.text)![1]!;
    const u = await auth.verifyEmail(t.deps, verify);
    assert.ok(u.emailVerifiedAt);
    assert.equal(u.role, "client");
    await assert.rejects(auth.verifyEmail(t.deps, verify), code("invalid_token"));
    assert.throws(() => auth.requireAdmin(u), code("forbidden"));
    void client;

    await auth.signup(t.deps, { ...pro, email: "jeremy@alpentic.test", company: "Alpentic" });
    const token = /t=(tok\d+)/.exec(t.mailer.to("jeremy@alpentic.test")[0]!.text)![1]!;
    const admin = await auth.verifyEmail(t.deps, token);
    assert.equal(admin.role, "admin");
    assert.equal(auth.requireAdmin(admin).id, admin.id);
  });

  it("l'admin désigné n'a aucun droit tant que l'adresse n'est pas vérifiée", async () => {
    const t = testDeps();
    const s = await auth.signup(t.deps, { ...pro, email: "jeremy@alpentic.test", company: "A" });
    assert.throws(() => auth.requireAdmin(s.user), code("forbidden"));
    assert.throws(() => auth.requireAdmin(null), code("unauthenticated"));
  });

  it("le lien de vérification expire après 3 jours", async () => {
    const t = testDeps();
    await auth.signup(t.deps, pro);
    t.clock.advance(73 * 36e5);
    await assert.rejects(auth.verifyEmail(t.deps, "tok1"), code("invalid_token"));
  });

  it("réinitialise le mot de passe et ferme les autres sessions", async () => {
    const t = testDeps();
    const old = await auth.signup(t.deps, pro);
    await auth.requestPasswordReset(t.deps, "JO@chalet.fr", "ip");
    const link = t.mailer.to("jo@chalet.fr").at(-1)!.text;
    const token = /mot-de-passe\?t=(tok\d+)/.exec(link)![1]!;
    const s = await auth.resetPassword(t.deps, token, "nouveau-mot-de-passe");
    assert.equal(await auth.currentUser(t.deps, old.token), null);
    assert.equal((await auth.currentUser(t.deps, s.token))?.id, old.user.id);
    await auth.login(t.deps, { email: pro.email, password: "nouveau-mot-de-passe", ip: "x" });
    await assert.rejects(auth.resetPassword(t.deps, token, "encore-un-autre-mdp"), code("invalid_token"));
  });

  it("la demande de réinitialisation ne révèle pas si un compte existe", async () => {
    const t = testDeps();
    await auth.requestPasswordReset(t.deps, "personne@x.fr", "ip");
    assert.equal(t.mailer.sent.length, 0);
  });

  it("le lien de réinitialisation expire après une heure", async () => {
    const t = testDeps();
    await auth.signup(t.deps, pro);
    await auth.requestPasswordReset(t.deps, pro.email, "ip");
    t.clock.advance(61 * 60e3);
    await assert.rejects(auth.resetPassword(t.deps, "tok3", "nouveau-mot-de-passe"), code("invalid_token"));
  });

  it("change le mot de passe seulement avec l'ancien", async () => {
    const t = testDeps();
    const s = await auth.signup(t.deps, pro);
    await assert.rejects(auth.changePassword(t.deps, s.user, "faux-ancien-mdp", "nouveau-mot-de-passe"), code("bad_credentials"));
    const s2 = await auth.changePassword(t.deps, s.user, pro.password, "nouveau-mot-de-passe");
    assert.equal(await auth.currentUser(t.deps, s.token), null);
    assert.ok(await auth.currentUser(t.deps, s2.token));
  });
});
