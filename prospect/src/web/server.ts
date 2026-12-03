import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { html } from "hono/html";
import type { App, DraftRow, LeadRow } from "../app.ts";
import { getSetting, one } from "../db/index.ts";
import { statsLine } from "../text.ts";
import {
  DRAFT_STATUS, EVENT_LABEL, STATUS, activity, fmtDate, fmtDay, fmtDuration, jobLabel, layout, loginPage, statusPill,
} from "./views.ts";

// Tableau de bord en lecture : ce que l'agent a trouvé, étudié, préparé et envoyé.
// Protégé par un mot de passe unique (DASHBOARD_PASSWORD) et un cookie signé.

const COOKIE = "alp_session";
const SESSION_DAYS = 30;
const PAGE = 50;

type Ev = { id: number; at: Date; kind: string; lead_id: number | null; message: string; lead_name: string | null };

export function sign(secret: string, expires: number) {
  return `${expires}.${createHmac("sha256", secret).update(`session:${expires}`).digest("base64url")}`;
}

export function verify(secret: string, token: string | undefined, now = Date.now()) {
  if (!token) return false;
  const [exp, mac] = token.split(".");
  if (!exp || !mac || Number(exp) < now) return false;
  const expected = sign(secret, Number(exp)).split(".")[1]!;
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const samePassword = (given: string, real: string) => {
  const a = createHmac("sha256", "cmp").update(given).digest();
  const b = createHmac("sha256", "cmp").update(real).digest();
  return timingSafeEqual(a, b);
};

const eventClass = (k: string) => (k === "error" || k === "mail.failed" ? "error" : k.startsWith("mail.") ? "mail" : "");

function timeline(events: Ev[], withLead = true) {
  if (!events.length) return html`<p class="empty">Rien pour l'instant.</p>`;
  return html`<ol class="timeline">
    ${events.map(
      (e) => html`<li>
        <time datetime="${new Date(e.at).toISOString()}">${fmtDate(e.at)}</time>
        <div><span class="k ${eventClass(e.kind)}">${EVENT_LABEL[e.kind] ?? e.kind}</span>${withLead && e.lead_id ? html`<a href="/prospects/${e.lead_id}">${e.message}</a>` : e.message}</div>
      </li>`,
    )}
  </ol>`;
}

export function createServer(app: App) {
  const web = new Hono();
  const secret = `${app.config.DASHBOARD_PASSWORD}:${app.config.TELEGRAM_BOT_TOKEN}`;
  const secure = app.config.PUBLIC_URL.startsWith("https://");

  web.get("/healthz", async (c) => {
    try {
      await app.sql`SELECT 1`;
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  web.get("/login", (c) => c.html(loginPage()));
  web.post("/login", async (c) => {
    const form = await c.req.parseBody();
    if (typeof form.password !== "string" || !samePassword(form.password, app.config.DASHBOARD_PASSWORD)) {
      await new Promise((r) => setTimeout(r, 800)); // freine les essais en série
      return c.html(loginPage("Mot de passe incorrect."), 401);
    }
    const expires = Date.now() + SESSION_DAYS * 86_400_000;
    setCookie(c, COOKIE, sign(secret, expires), { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
    return c.redirect("/");
  });
  web.post("/logout", (c) => {
    deleteCookie(c, COOKIE, { path: "/" });
    return c.redirect("/login");
  });

  web.use("*", async (c, next) => {
    if (!verify(secret, getCookie(c, COOKIE))) return c.redirect("/login");
    c.header("Cache-Control", "no-store");
    await next();
  });

  // ── Vue d'ensemble ──────────────────────────────────────────────────────────
  web.get("/", async (c) => {
    const k = one(await app.sql<Record<string, number>[]>`
      SELECT
        (SELECT count(*) FROM leads)::int AS total,
        (SELECT count(*) FROM leads WHERE researched_at IS NOT NULL)::int AS studied,
        (SELECT count(*) FROM leads WHERE status IN ('qualified','draft_ready','contacted','replied','won'))::int AS interesting,
        (SELECT count(*) FROM drafts WHERE status = 'pending')::int AS pending,
        (SELECT count(DISTINCT lead_id) FROM drafts WHERE status = 'sent')::int AS contacted,
        (SELECT count(*) FROM drafts WHERE status = 'sent')::int AS sent,
        (SELECT count(*) FROM leads WHERE status IN ('replied','won'))::int AS replied,
        (SELECT count(*) FROM leads WHERE status = 'won')::int AS won,
        (SELECT count(*) FROM leads WHERE researched_at > now() - interval '7 days')::int AS studied7,
        (SELECT count(*) FROM drafts WHERE sent_at > now() - interval '7 days')::int AS sent7
    `);
    const runs = await app.sql<{ job: string; started_at: Date; finished_at: Date | null; ok: boolean | null; stats: Record<string, unknown>; error: string | null }[]>`
      SELECT job, started_at, finished_at, ok, stats, error FROM runs ORDER BY started_at DESC LIMIT 8
    `;
    const events = await app.sql<Ev[]>`
      SELECT e.id, e.at, e.kind, e.lead_id, e.message, l.name AS lead_name
      FROM events e LEFT JOIN leads l ON l.id = e.lead_id ORDER BY e.at DESC LIMIT 25
    `;
    const top = await app.sql<LeadRow[]>`
      SELECT * FROM leads WHERE status IN ('draft_ready','qualified') ORDER BY score DESC NULLS LAST LIMIT 8
    `;
    const paused = await getSetting(app.sql, "paused", false);
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
    const funnel: [string, number, string][] = [
      ["Prospects trouvés", k.total!, ""],
      ["Étudiés par l'agent", k.studied!, pct(k.studied!, k.total!)],
      ["Jugés intéressants", k.interesting!, pct(k.interesting!, k.studied!)],
      ["Contactés", k.contacted!, pct(k.contacted!, k.interesting!)],
      ["Ont répondu", k.replied!, pct(k.replied!, k.contacted!)],
      ["Devenus clients", k.won!, pct(k.won!, k.replied!)],
    ];

    const body = html`
      <h1>Vue d'ensemble</h1>
      <p class="sub">Ce que l'agent a fait. Les brouillons se valident dans Telegram : rien ne part sans toi.</p>
      <section class="grid kpis" aria-label="Chiffres clés">
        <div class="kpi"><b>${k.total}</b><span>prospects en base</span></div>
        <div class="kpi"><b>${k.studied7}</b><span>étudiés cette semaine</span></div>
        <div class="kpi ${k.pending ? "hot" : ""}"><b>${k.pending}</b><span>brouillons à valider</span></div>
        <div class="kpi"><b>${k.sent7}</b><span>e-mails envoyés cette semaine</span></div>
        <div class="kpi"><b>${k.replied}</b><span>réponses</span></div>
        <div class="kpi"><b>${k.won}</b><span>clients gagnés</span></div>
      </section>
      <div class="grid cols">
        <div class="stack">
          <section class="card">
            <h2>Dernières actions</h2>
            ${timeline(events)}
            <p><a href="/journal">Tout le journal</a></p>
          </section>
        </div>
        <div class="stack">
          <section class="card">
            <h2>Entonnoir</h2>
            <ul class="funnel">
              ${funnel.map(([label, n, rate]) => html`<li><span>${label}</span><span><b>${n}</b> <span class="muted">${rate}</span></span></li>`)}
            </ul>
          </section>
          <section class="card">
            <h2>Meilleures pistes</h2>
            ${top.length
              ? html`<div class="table-wrap"><table><tbody>
                  ${top.map((l) => html`<tr><td><a href="/prospects/${l.id}">${l.name}</a><br><span class="muted">${l.commune}</span></td><td class="num"><span class="score ${(l.score ?? 0) >= 75 ? "hi" : ""}">${l.score}</span></td><td>${statusPill(l.status)}</td></tr>`)}
                </tbody></table></div>`
              : html`<p class="empty">Les pistes apparaîtront après la première étude de nuit.</p>`}
          </section>
          <section class="card">
            <h2>Tâches récentes</h2>
            ${runs.length
              ? html`<div class="table-wrap"><table>
                  <thead><tr><th>Tâche</th><th>Début</th><th class="hide-sm">Durée</th><th>Résultat</th></tr></thead>
                  <tbody>${runs.map(
                    (r) => html`<tr>
                      <td>${jobLabel(r.job)}</td><td class="muted">${fmtDate(r.started_at)}</td>
                      <td class="muted hide-sm">${fmtDuration(r.started_at, r.finished_at)}</td>
                      <td>${r.ok === false ? html`<span class="pill red" title="${r.error ?? ""}">Échec</span>` : r.ok ? html`<span class="muted">${statsLine(r.stats, { skipZero: true })}</span>` : html`<span class="pill amber">En cours</span>`}</td>
                    </tr>`,
                  )}</tbody></table></div>`
              : html`<p class="empty">Aucune tâche lancée pour l'instant.</p>`}
          </section>
        </div>
      </div>`;
    return c.html(layout({ title: "Vue d'ensemble", path: "/", paused, body }));
  });

  // ── Prospects ───────────────────────────────────────────────────────────────
  web.get("/prospects", async (c) => {
    const status = c.req.query("statut") ?? "";
    const commune = c.req.query("commune") ?? "";
    const q = (c.req.query("q") ?? "").trim();
    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const where = app.sql`
      WHERE true
      ${status && STATUS[status] ? app.sql`AND status = ${status}` : app.sql``}
      ${commune ? app.sql`AND commune = ${commune}` : app.sql``}
      ${q ? app.sql`AND (name ILIKE ${"%" + q + "%"} OR legal_name ILIKE ${"%" + q + "%"})` : app.sql``}
    `;
    const rows = await app.sql<LeadRow[]>`
      SELECT * FROM leads ${where}
      ORDER BY (status = 'new'), score DESC NULLS LAST, updated_at DESC
      LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}
    `;
    const communes = await app.sql<{ commune: string; n: number }[]>`SELECT commune, count(*)::int AS n FROM leads WHERE commune IS NOT NULL GROUP BY commune ORDER BY commune`;
    const more = rows.length > PAGE;
    const qs = (p: number) => `?${new URLSearchParams({ statut: status, commune, q, page: String(p) })}`;
    const body = html`
      <h1>Prospects</h1>
      <p class="sub">Établissements trouvés dans l'annuaire officiel, puis étudiés par l'agent.</p>
      <form class="filters" method="get" role="search">
        <input type="search" name="q" value="${q}" placeholder="Nom de l'établissement" aria-label="Rechercher">
        <select name="statut" aria-label="Statut"><option value="">Tous les statuts</option>
          ${Object.entries(STATUS).map(([v, s]) => html`<option value="${v}" ${v === status ? "selected" : ""}>${s.label}</option>`)}
        </select>
        <select name="commune" aria-label="Commune"><option value="">Toutes les communes</option>
          ${communes.map((x) => html`<option value="${x.commune}" ${x.commune === commune ? "selected" : ""}>${x.commune} (${x.n})</option>`)}
        </select>
        <button class="btn ghost">Filtrer</button>
      </form>
      <section class="card">
        ${rows.length
          ? html`<div class="table-wrap"><table>
              <thead><tr><th>Établissement</th><th class="hide-sm">Activité</th><th class="num">Score</th><th>Statut</th><th class="hide-sm">Mis à jour</th></tr></thead>
              <tbody>${rows.slice(0, PAGE).map(
                (l) => html`<tr>
                  <td><a href="/prospects/${l.id}">${l.name}</a><br><span class="muted">${l.commune}</span></td>
                  <td class="hide-sm muted">${activity(l.naf)}</td>
                  <td class="num"><span class="score ${(l.score ?? 0) >= 75 ? "hi" : ""}">${l.score ?? "—"}</span></td>
                  <td>${statusPill(l.status)}</td>
                  <td class="hide-sm muted">${fmtDate(l.updated_at)}</td>
                </tr>`,
              )}</tbody></table></div>`
          : html`<p class="empty">Aucun prospect ne correspond.</p>`}
      </section>
      <nav class="pager" aria-label="Pages">
        ${page > 1 ? html`<a class="btn ghost" href="${qs(page - 1)}">Page précédente</a>` : ""}
        ${more ? html`<a class="btn ghost" href="${qs(page + 1)}">Page suivante</a>` : ""}
      </nav>`;
    return c.html(layout({ title: "Prospects", path: "/prospects", paused: await getSetting(app.sql, "paused", false), body }));
  });

  web.get("/prospects/:id{[0-9]+}", async (c) => {
    const id = Number(c.req.param("id"));
    const [l] = await app.sql<LeadRow[]>`SELECT * FROM leads WHERE id = ${id}`;
    if (!l) return c.html(layout({ title: "Introuvable", path: "/prospects", body: html`<h1>Prospect introuvable</h1><p><a href="/prospects">Retour à la liste</a></p>` }), 404);
    const drafts = await app.sql<DraftRow[]>`SELECT * FROM drafts WHERE lead_id = ${id} ORDER BY created_at DESC`;
    const events = await app.sql<Ev[]>`SELECT id, at, kind, lead_id, message, NULL AS lead_name FROM events WHERE lead_id = ${id} ORDER BY at DESC LIMIT 50`;
    const obs = l.audit.observations ?? [];
    const body = html`
      <p><a href="/prospects" class="muted">← Prospects</a></p>
      <h1>${l.name}</h1>
      <p class="sub">${activity(l.naf)} à ${l.commune} · ${statusPill(l.status)}</p>
      <div class="grid cols">
        <div class="stack">
          <section class="card">
            <h2>Ce que l'agent a vu</h2>
            ${l.angle ? html`<p>${l.angle}</p>` : ""}
            ${obs.length ? html`<ul class="obs">${obs.map((o) => html`<li>${o}</li>`)}</ul>` : html`<p class="empty">${l.researched_at ? "Aucun constat particulier." : "Pas encore étudié."}</p>`}
            ${l.audit.discard_reason ? html`<p class="muted">Écarté : ${l.audit.discard_reason}</p>` : ""}
            ${l.research_error ? html`<p class="error">Dernière erreur : ${l.research_error}</p>` : ""}
          </section>
          <section class="card">
            <h2>E-mails</h2>
            ${drafts.length
              ? drafts.map(
                  (d) => html`<article class="stack" style="padding:.4rem 0 1rem">
                    <p><b>${d.kind === "followup" ? "Relance" : "Premier e-mail"}</b> · <span class="muted">${DRAFT_STATUS[d.status]}, ${fmtDate(d.sent_at ?? d.decided_at ?? d.created_at)}</span></p>
                    <div class="mail"><b>${d.subject}</b>\n\n${d.body}</div>
                    ${d.error ? html`<p class="error">${d.error}</p>` : ""}
                  </article>`,
                )
              : html`<p class="empty">Aucun brouillon.</p>`}
          </section>
        </div>
        <div class="stack">
          <section class="card">
            <h2>Fiche</h2>
            <dl class="facts">
              <dt>Tri</dt><dd>${l.triage !== null ? html`${l.triage} / 100${l.triage_reason ? html` <span class="muted">(${l.triage_reason})</span>` : ""}` : "—"}</dd>
              <dt>Score</dt><dd><span class="score ${(l.score ?? 0) >= 75 ? "hi" : ""}">${l.score ?? "—"}</span>${l.score !== null ? " / 100" : ""}</dd>
              <dt>Offre</dt><dd>${l.offer ?? "—"}</dd>
              <dt>Site</dt><dd>${l.website ? html`<a href="${l.website}" target="_blank" rel="noopener noreferrer">${l.website}</a>` : "aucun trouvé"}</dd>
              <dt>Vitesse</dt><dd>${l.pagespeed !== null ? `${l.pagespeed} / 100 sur mobile` : "—"}</dd>
              <dt>E-mail</dt><dd>${l.email ?? "—"}</dd>
              <dt>Téléphone</dt><dd>${l.phone ?? "—"}</dd>
              <dt>Adresse</dt><dd>${l.address ?? "—"}</dd>
              <dt>Société</dt><dd>${l.legal_name ?? "—"}${l.siret ? html`<br><span class="muted">SIRET ${l.siret}</span>` : ""}</dd>
              <dt>Ouvert le</dt><dd>${fmtDay(l.opened_on)}</dd>
              <dt>Étudié le</dt><dd>${fmtDate(l.researched_at)}</dd>
            </dl>
          </section>
          <section class="card"><h2>Historique</h2>${timeline(events, false)}</section>
        </div>
      </div>`;
    return c.html(layout({ title: l.name, path: "/prospects", paused: await getSetting(app.sql, "paused", false), body }));
  });

  // ── Journal ─────────────────────────────────────────────────────────────────
  web.get("/journal", async (c) => {
    const kind = c.req.query("type") ?? "";
    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const rows = await app.sql<Ev[]>`
      SELECT e.id, e.at, e.kind, e.lead_id, e.message, l.name AS lead_name
      FROM events e LEFT JOIN leads l ON l.id = e.lead_id
      ${kind && EVENT_LABEL[kind] ? app.sql`WHERE e.kind = ${kind}` : app.sql``}
      ORDER BY e.at DESC LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}
    `;
    const qs = (p: number) => `?${new URLSearchParams({ type: kind, page: String(p) })}`;
    const body = html`
      <h1>Journal</h1>
      <p class="sub">Chaque action de l'agent, la plus récente en haut.</p>
      <form class="filters" method="get">
        <select name="type" aria-label="Type d'action"><option value="">Toutes les actions</option>
          ${Object.entries(EVENT_LABEL).map(([v, label]) => html`<option value="${v}" ${v === kind ? "selected" : ""}>${label}</option>`)}
        </select>
        <button class="btn ghost">Filtrer</button>
      </form>
      <section class="card">${timeline(rows.slice(0, PAGE))}</section>
      <nav class="pager" aria-label="Pages">
        ${page > 1 ? html`<a class="btn ghost" href="${qs(page - 1)}">Plus récent</a>` : ""}
        ${rows.length > PAGE ? html`<a class="btn ghost" href="${qs(page + 1)}">Plus ancien</a>` : ""}
      </nav>`;
    return c.html(layout({ title: "Journal", path: "/journal", paused: await getSetting(app.sql, "paused", false), body }));
  });

  // ── Opportunités ────────────────────────────────────────────────────────────
  web.get("/opportunites", async (c) => {
    const rows = await app.sql<{ id: number; source: string; title: string; buyer: string | null; url: string | null; deadline: Date | null; relevance: number | null; summary: string | null; status: string; created_at: Date }[]>`
      SELECT * FROM opportunities ORDER BY created_at DESC LIMIT 100
    `;
    const label: Record<string, string> = { new: "Nouveau", notified: "Signalé", interested: "Intéressant", dismissed: "Écarté" };
    const body = html`
      <h1>Opportunités</h1>
      <p class="sub">Appels d'offres publics en Savoie et missions repérées dans les alertes des plateformes freelance.</p>
      <section class="card">
        ${rows.length
          ? html`<div class="table-wrap"><table>
              <thead><tr><th>Annonce</th><th class="num">Pertinence</th><th class="hide-sm">Réponse avant</th><th>Statut</th></tr></thead>
              <tbody>${rows.map(
                (o) => html`<tr>
                  <td>${o.url ? html`<a href="${o.url}" target="_blank" rel="noopener noreferrer">${o.title}</a>` : o.title}
                    <br><span class="muted">${o.source === "boamp" ? "Marché public" : "Plateforme"}${o.buyer ? `, ${o.buyer}` : ""}</span>
                    ${o.summary ? html`<br><span class="muted">${o.summary}</span>` : ""}</td>
                  <td class="num"><span class="score ${(o.relevance ?? 0) >= 60 ? "hi" : ""}">${o.relevance ?? "—"}</span></td>
                  <td class="hide-sm muted">${fmtDay(o.deadline)}</td>
                  <td><span class="pill ${o.status === "interested" ? "amber" : "muted"}">${label[o.status] ?? o.status}</span></td>
                </tr>`,
              )}</tbody></table></div>`
          : html`<p class="empty">Aucune opportunité pour l'instant.</p>`}
      </section>`;
    return c.html(layout({ title: "Opportunités", path: "/opportunites", paused: await getSetting(app.sql, "paused", false), body }));
  });

  return web;
}
