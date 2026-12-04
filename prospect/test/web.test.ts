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
    assert.equal(verify("s", sign("s", Date.now() + 1000)), true);
    assert.equal(verify("s", sign("autre", Date.now() + 1000)), false);
    assert.equal(verify("s", sign("s", Date.now() - 1)), false);
    assert.equal(verify("s", "123.abc"), false);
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
