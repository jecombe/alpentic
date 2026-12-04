import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { freshDb, insertDraft, insertLead, makeApp } from "./helpers.ts";
import type { Db } from "../src/db/index.ts";
import { createServer, sign, verify } from "../src/web/server.ts";
import { askClaude, ClaudeError, jsonSchema } from "../src/ai/claude.ts";
import { getLead } from "./helpers.ts";
import { inviteSeller, linkTelegram, loginLink, setSellerActive, setSellerRights, takeLead } from "../src/sales/service.ts";

let fresh: Awaited<ReturnType<typeof freshDb>>;
let db: Db;
before(async () => {
  fresh = await freshDb();
  db = fresh.db;
});
after(async () => fresh.drop());

describe("tableau de bord", () => {
  async function login(web: ReturnType<typeof createServer>) {
    const res = await web.request("/login", { method: "POST", body: new URLSearchParams({ password: "motdepasse-de-test-123" }) });
    assert.equal(res.status, 302);
    return res.headers.get("set-cookie")!.split(";")[0]!;
  }

  it("redirige vers la connexion sans session", async () => {
    const web = createServer(makeApp(db).app);
    const res = await web.request("/prospects");
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/login");
  });

  it("refuse un mauvais mot de passe", async () => {
    const web = createServer(makeApp(db).app);
    const res = await web.request("/login", { method: "POST", body: new URLSearchParams({ password: "non" }) });
    assert.equal(res.status, 401);
  });

  it("rejette un cookie falsifié ou expiré", () => {
    assert.equal(verify("s", sign("s", Date.now() + 1000)), "a");
    assert.equal(verify("s", sign("s", Date.now() + 1000, "s7")), "s7");
    assert.equal(verify("s", sign("autre", Date.now() + 1000)), null);
    assert.equal(verify("s", sign("s", Date.now() - 1)), null);
    assert.equal(verify("s", "123.abc"), null);
    // Changer « s7 » en « s8 » dans un vrai jeton ne donne pas accès au compte n° 8
    assert.equal(verify("s", sign("s", Date.now() + 1000, "s7").replace(/^s7/, "s8")), null);
    assert.equal(verify("s", sign("s", Date.now() + 1000, "x")), null);
  });

  it("affiche toutes les pages et échappe les données", async () => {
    const { app } = makeApp(db);
    const web = createServer(app);
    const cookie = await login(web);
    const id = await insertLead(db, { name: "<script>alert(1)</script>", status: "draft_ready", score: 91, email: "a@b.example", audit: ({ observations: ["Site lent"] }) });
    await insertDraft(db, { lead_id: id, subject: "Objet test", body: "Corps test" });
    await app.repo.events.log("lead.researched", "Étude de test", { leadId: id });
    await app.repo.runs.succeed(await app.repo.runs.start("enrich"), { studied: 4, drafts: 1 });
    await app.repo.opportunities.insert({ source: "boamp", external_id: "x1", title: "Refonte du site", relevance: 80 });
    const off = await app.repo.opportunities.insert({ source: "boamp", external_id: "x2", title: "Essoreuse de blanchisserie", relevance: 5 });
    await app.repo.opportunities.setStatus(off!, "dismissed");

    for (const [path, expected] of [
      ["/", "brouillons à valider"],
      ["/prospects", "Prospects"],
      ["/prospects?statut=draft_ready&q=script", "Brouillon prêt"],
      [`/prospects/${id}`, "Objet test"],
      ["/journal", "Étude de test"],
      ["/opportunites", "Refonte du site"],
      ["/opportunites", "1 annonce hors sujet masquée"],
      ["/opportunites?tous=1", "Essoreuse de blanchisserie"],
    ] as const) {
      const res = await web.request(path, { headers: { cookie } });
      assert.equal(res.status, 200, path);
      const page = await res.text();
      assert.ok(page.includes(expected), `${path} contient « ${expected} »`);
      assert.ok(!page.includes("<script>alert(1)</script>"), `${path} échappe le HTML`);
    }
    const overview = await (await web.request("/", { headers: { cookie } })).text();
    assert.match(overview, /4 étudiés, 1 brouillon\b/);
    assert.equal((await web.request("/prospects/999999", { headers: { cookie } })).status, 404);
  });

  it("répond à la sonde de santé sans connexion", async () => {
    const web = createServer(makeApp(db).app);
    const res = await web.request("/healthz");
    assert.deepEqual(await res.json(), { ok: true });
  });
});

describe("tableau de bord des commerciaux", () => {
  let tg = 6100;
  async function adminCookie(web: ReturnType<typeof createServer>) {
    const res = await web.request("/login", { method: "POST", body: new URLSearchParams({ password: "motdepasse-de-test-123" }) });
    return res.headers.get("set-cookie")!.split(";")[0]!;
  }
  async function sellerLogin(app: ReturnType<typeof makeApp>["app"], web: ReturnType<typeof createServer>, name: string, rights = ["prendre"]) {
    const r = await inviteSeller(app, name);
    assert.ok(!("error" in r));
    const linked = await linkTelegram(app, r.token, { id: ++tg });
    assert.ok(linked.ok);
    await setSellerRights(app, r.seller.id, rights);
    const seller = (await app.repo.sellers.byId(r.seller.id))!;
    const path = new URL(await loginLink(app, seller)).pathname;
    // Ouvrir le lien (aperçu de Telegram, navigateur) n'utilise pas le jeton
    const preview = await web.request(path);
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /Se connecter/);
    const res = await web.request(path, { method: "POST" });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/mes");
    const again = await web.request(path, { method: "POST" });
    assert.equal(again.status, 401, "le lien ne sert qu'une fois");
    return { seller, cookie: res.headers.get("set-cookie")!.split(";")[0]! };
  }

  it("un commercial ne voit que ses prospects et les libres", async () => {
    const { app } = makeApp(db);
    const web = createServer(app);
    const simon = await sellerLogin(app, web, "Simon W");
    const paul = await sellerLogin(app, web, "Paul W");
    const mine = await insertLead(db, { name: "Chalet de Simon", status: "draft_ready", score: 80, phone: "04 79 11 22 33" });
    const theirs = await insertLead(db, { name: "Chalet de Paul", status: "draft_ready", score: 80 });
    const free = await insertLead(db, { name: "Chalet libre W", status: "qualified", score: 95 });
    await takeLead(app, simon.seller, mine);
    await takeLead(app, paul.seller, theirs);
    const get = (path: string) => web.request(path, { headers: { cookie: simon.cookie } });

    for (const path of ["/", "/prospects", "/journal", "/equipe", `/equipe/${paul.seller.id}`, "/opportunites"]) {
      const res = await get(path);
      assert.equal(res.status, 302, path);
      assert.equal(res.headers.get("location"), "/mes", path);
    }
    const mes = await (await get("/mes")).text();
    assert.ok(mes.includes("Chalet de Simon") && !mes.includes("Chalet de Paul"));
    assert.ok(mes.includes('href="tel:0479112233"'));
    assert.ok((await (await get("/a-prendre")).text()).includes("Chalet libre W"));
    assert.equal((await get(`/prospects/${theirs}`)).status, 404, "la fiche d'un collègue est introuvable");
    assert.equal((await get(`/prospects/${free}`)).status, 200);
    const fiche = await (await get(`/prospects/${mine}`)).text();
    assert.ok(fiche.includes("Où en es-tu ?"));
    assert.ok(!fiche.includes("Faire un devis"), "pas de devis sans le droit");
  });

  it("prendre, changer d'étape, noter depuis le site ; refus sur le prospect d'un autre", async () => {
    const { app, rec } = makeApp(db);
    const web = createServer(app);
    const simon = await sellerLogin(app, web, "Simon X", ["prendre", "devis"]);
    const paul = await sellerLogin(app, web, "Paul X");
    const id = await insertLead(db, { name: "Hôtel X", status: "qualified", score: 88, email: "hotel@x.example" });
    const post = (cookie: string, path: string, body: Record<string, string> = {}) =>
      web.request(path, { method: "POST", headers: { cookie }, body: new URLSearchParams(body) });

    assert.equal((await post(simon.cookie, `/prospects/${id}/prendre`)).status, 302);
    assert.equal((await getLead(db, id))!.assigned_to, simon.seller.id);
    assert.match(rec.texts.at(-1)!, /Simon X<\/b> prend/);

    await post(paul.cookie, `/prospects/${id}/etape`, { etape: "gagne" });
    await post(paul.cookie, `/prospects/${id}/attribuer`, { commercial: String(paul.seller.id) });
    assert.equal((await getLead(db, id))!.stage, "a_contacter");
    assert.equal((await getLead(db, id))!.assigned_to, simon.seller.id, "un commercial ne s'attribue rien");

    await post(simon.cookie, `/prospects/${id}/etape`, { etape: "devis" });
    await post(simon.cookie, `/prospects/${id}/note`, { note: "Devis envoyé, relancer lundi <b>" });
    const fiche = await web.request(`/prospects/${id}`, { headers: { cookie: simon.cookie } });
    const page = await fiche.text();
    assert.equal((await getLead(db, id))!.stage, "devis");
    assert.ok(page.includes('value="devis" aria-pressed="true"'), "l'étape en cours est mise en évidence");
    assert.ok(page.includes("relancer lundi &lt;b&gt;"));
    assert.ok(page.includes("/compte/devis?email=hotel%40x.example"), "lien vers la page Devis du site");
  });

  it("l'admin crée un commercial, voit son lien une fois, règle ses droits et le désactive", async () => {
    const { app } = makeApp(db);
    const web = createServer(app, { botUsername: () => "alpentic_bot" });
    const cookie = await adminCookie(web);
    const res = await web.request("/equipe", { method: "POST", headers: { cookie }, body: new URLSearchParams({ name: "Simon Équipe" }) });
    const page = await res.text();
    const link = /https:\/\/t\.me\/alpentic_bot\?start=([A-Za-z0-9_-]{32})/.exec(page);
    assert.ok(link, "le lien d'invitation est affiché");
    const team = await (await web.request("/equipe", { headers: { cookie } })).text();
    assert.ok(team.includes("Simon Équipe") && !team.includes(link[1]!), "puis plus jamais");

    const s = (await app.repo.sellers.all()).find((x) => x.name === "Simon Équipe")!;
    const body = new URLSearchParams();
    body.append("droits", "devis");
    body.append("droits", "envoyer");
    await web.request(`/equipe/${s.id}/droits`, { method: "POST", headers: { cookie }, body });
    assert.deepEqual((await app.repo.sellers.byId(s.id))!.rights, ["envoyer", "devis"]);
    await web.request(`/equipe/${s.id}/email`, { method: "POST", headers: { cookie }, body: new URLSearchParams({ email: "simon@equipe.example" }) });
    assert.equal((await app.repo.sellers.byId(s.id))!.email, "simon@equipe.example");
    const detail = await web.request(`/equipe/${s.id}`, { headers: { cookie } });
    assert.equal(detail.status, 200);

    const lead = await insertLead(db, { name: "Attribué Y", status: "qualified", score: 70 });
    await web.request(`/prospects/${lead}/attribuer`, { method: "POST", headers: { cookie }, body: new URLSearchParams({ commercial: String(s.id) }) });
    assert.equal((await getLead(db, lead))!.assigned_to, s.id);
    const list = await (await web.request(`/prospects?commercial=${s.id}`, { headers: { cookie } })).text();
    assert.ok(list.includes("Attribué Y"));
  });

  it("une session de commercial désactivé ne marche plus ; un POST d'un autre site est refusé", async () => {
    const { app } = makeApp(db);
    const web = createServer(app);
    const s = await sellerLogin(app, web, "Simon Z");
    assert.equal((await web.request("/mes", { headers: { cookie: s.cookie } })).status, 200);
    const forged = await web.request("/prospects/1/note", { method: "POST", headers: { cookie: s.cookie, origin: "https://evil.example", host: "localhost" }, body: new URLSearchParams({ note: "x" }) });
    assert.equal(forged.status, 403);
    await setSellerActive(app, s.seller.id, false);
    const res = await web.request("/mes", { headers: { cookie: s.cookie } });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/login");
  });
});

describe("appel à Claude Code", () => {
  // Un faux binaire `claude` qui enregistre ses arguments et renvoie une réponse au format réel
  async function fakeClaude(output: unknown, code = 0) {
    const dir = await mkdtemp(join(tmpdir(), "fake-claude-"));
    const bin = join(dir, "claude");
    const log = join(dir, "args.json");
    await writeFile(
      bin,
      `#!/usr/bin/env node
const fs = require("fs");
let input = ""; process.stdin.on("data", d => input += d).on("end", () => {
  fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), input }));
  process.stdout.write(${JSON.stringify(JSON.stringify(output))});
  process.exit(${code});
});`,
    );
    await chmod(bin, 0o755);
    return { bin, log };
  }

  const schema = z.object({ score: z.number() });
  const result = (structured: unknown, extra = {}) => ({ type: "result", is_error: false, subtype: "success", result: "", structured_output: structured, usage: { input_tokens: 3, cache_creation_input_tokens: 1000, output_tokens: 50, server_tool_use: { web_search_requests: 2 } }, ...extra });

  it("lance Claude sans contexte superflu et valide la réponse", async () => {
    const { bin, log } = await fakeClaude(result({ score: 77 }));
    const r = await askClaude({ bin, model: "opus", timeoutMs: 10_000 }, { system: "SYS", prompt: "Étudie ce chalet", schema, tools: ["WebSearch", "WebFetch"] });
    assert.deepEqual(r.data, { score: 77 });
    assert.deepEqual(r.usage, { inputTokens: 1003, outputTokens: 50, webSearches: 2 });
    const { args, input } = JSON.parse(await (await import("node:fs/promises")).readFile(log, "utf8"));
    assert.equal(input, "Étudie ce chalet");
    for (const flag of ["-p", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"]) assert.ok(args.includes(flag), flag);
    assert.equal(args[args.indexOf("--setting-sources") + 1], "");
    assert.equal(args[args.indexOf("--tools") + 1], "WebSearch,WebFetch");
    assert.equal(args[args.indexOf("--system-prompt") + 1], "SYS");
    assert.ok(JSON.parse(args[args.indexOf("--json-schema") + 1]).properties.score);
  });

  it("produit un schéma accepté par Claude Code (draft-07, sans $schema)", () => {
    const s = jsonSchema(z.object({ a: z.string().nullable(), b: z.array(z.number()) }));
    assert.equal("$schema" in s, false);
    assert.equal(s.type, "object");
  });

  it("signale une réponse hors format", async () => {
    const { bin } = await fakeClaude(result({ score: "élevé" }));
    await assert.rejects(askClaude({ bin, model: "opus", timeoutMs: 10_000 }, { system: "", prompt: "x", schema }), ClaudeError);
  });

  it("remonte l'erreur quand l'abonnement est à sa limite", async () => {
    const { bin } = await fakeClaude(result(null, { is_error: true, subtype: "error_during_execution", result: "Usage limit reached" }), 1);
    await assert.rejects(askClaude({ bin, model: "opus", timeoutMs: 10_000 }, { system: "", prompt: "x", schema }), /limit/);
  });

  it("signale un binaire introuvable", async () => {
    await assert.rejects(askClaude({ bin: "/nulle/part/claude", model: "opus", timeoutMs: 5_000 }, { system: "", prompt: "x", schema }), /Impossible de lancer/);
  });
});
