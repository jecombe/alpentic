import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono, type Context, type Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { html } from "hono/html";
import type { App } from "../app.ts";
import type { EventRow } from "../db/repo.ts";
import { LEAD_STATUSES, type LeadStatus } from "../db/schema.ts";
import { statsLine } from "../text.ts";
import {
  DRAFT_STATUS, EVENT_LABEL, STATUS, activity, fmtDate, fmtDay, fmtDuration, jobLabel, layout, loginPage, magicPage, stagePill, statusPill, type WebUser, needPills } from "./views.ts";
import { registerSales, teamSummary } from "./sales.ts";
import { consumeLogin } from "../sales/service.ts";
import { may, sellerActorOf } from "./guards.ts";
import { NEED_FILTERS, type NeedFilter } from "../needs.ts";

// Tableau de bord : ce que l'agent a trouvé, étudié, préparé et envoyé, et le travail de l'équipe.
// Deux sortes de comptes, chacun dans un cookie signé :
// - l'admin (Jérémy), avec le mot de passe DASHBOARD_PASSWORD, voit et règle tout ;
// - un commercial, connecté par un lien à usage unique que le bot lui envoie (/connexion),
//   ne voit que ses prospects et les prospects libres.

const COOKIE = "alp_session";
const SESSION_DAYS = 30;
const PAGE = 50;

const SELLER_SESSION_DAYS = 14;

type Ev = EventRow;
export type WebEnv = { Variables: { user: WebUser } };

// Jeton de session : « qui.expiration.signature », qui = « a » (admin) ou « s12 » (commercial n° 12)
export function sign(secret: string, expires: number, who = "a") {
  return `${who}.${expires}.${createHmac("sha256", secret).update(`session:${who}:${expires}`).digest("base64url")}`;
}

// Renvoie « a », « s12 »… si le jeton est authentique et pas expiré, sinon null
export function verify(secret: string, token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [who, exp, mac] = token.split(".");
  if (!who || !exp || !mac || !/^(a|s\d+)$/.test(who) || !(Number(exp) >= now)) return null;
  const expected = sign(secret, Number(exp), who).split(".")[2]!;
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? who : null;
}

const samePassword = (given: string, real: string) => {
  const a = createHmac("sha256", "cmp").update(given).digest();
  const b = createHmac("sha256", "cmp").update(real).digest();
  return timingSafeEqual(a, b);
};

const eventClass = (k: string) => (k === "error" || k === "mail.failed" ? "error" : k.startsWith("mail.") ? "mail" : "");

export function timeline(events: Ev[], withLead = true) {
  if (!events.length) return html`<p class="empty">Rien pour l'instant.</p>`;
  return html`<ol class="timeline">
    ${events.map(
      (e) => html`<li>
        <time datetime="${new Date(e.at).toISOString()}">${fmtDate(e.at)}</time>
        <div><span class="k ${eventClass(e.kind)}">${EVENT_LABEL[e.kind] ?? e.kind}${e.seller_name ? ` · ${e.seller_name}` : ""}</span>${withLead && e.lead_id ? html`<a href="/prospects/${e.lead_id}">${e.message}</a>` : e.message}</div>
      </li>`,
    )}
  </ol>`;
}

export function createServer(app: App, opts: { botUsername?: () => string | undefined } = {}) {
  const web = new Hono<WebEnv>();
  const secret = `${app.config.DASHBOARD_PASSWORD}:${app.config.TELEGRAM_BOT_TOKEN}`;
  const secure = app.config.PUBLIC_URL.startsWith("https://");

  web.get("/healthz", async (c) => {
    try {
      await app.repo.ping();
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  const openSession = (c: Context, who: string, days: number) =>
    setCookie(c, COOKIE, sign(secret, Date.now() + days * 86_400_000, who), { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: days * 86_400 });

  // Contre les requêtes forgées depuis un autre site : un POST doit venir d'ici
  // (le cookie SameSite=Lax protège déjà ; ceci couvre les vieux navigateurs)
  web.use("*", async (c, next) => {
    if (c.req.method === "POST") {
      const origin = c.req.header("origin");
      const host = c.req.header("x-forwarded-host") ?? c.req.header("host");
      if (origin && host && origin !== "null" && new URL(origin).host !== host) return c.text("Requête refusée", 403);
    }
    await next();
  });

  web.get("/login", (c) => c.html(loginPage()));
  web.post("/login", async (c) => {
    const form = await c.req.parseBody();
    if (typeof form.password !== "string" || !samePassword(form.password, app.config.DASHBOARD_PASSWORD)) {
      await new Promise((r) => setTimeout(r, 800)); // freine les essais en série
      return c.html(loginPage("Mot de passe incorrect."), 401);
    }
    openSession(c, "a", SESSION_DAYS);
    return c.redirect("/");
  });

  // Lien envoyé par le bot. Le GET n'utilise pas le jeton (Telegram et les navigateurs ouvrent
  // parfois les liens en avance) : il faut appuyer sur le bouton, qui envoie un POST.
  web.get("/connexion/:token{[A-Za-z0-9_-]{32}}", (c) => c.html(magicPage(c.req.param("token"))));
  web.post("/connexion/:token{[A-Za-z0-9_-]{32}}", async (c) => {
    const seller = await consumeLogin(app, c.req.param("token"));
    if (!seller) {
      await new Promise((r) => setTimeout(r, 500));
      return c.html(loginPage("Ce lien est expiré ou a déjà servi. Écris /connexion au bot Telegram pour en recevoir un nouveau."), 401);
    }
    openSession(c, `s${seller.id}`, SELLER_SESSION_DAYS);
    return c.redirect("/mes");
  });
  web.post("/logout", (c) => {
    deleteCookie(c, COOKIE, { path: "/" });
    return c.redirect("/login");
  });

  web.use("*", async (c, next) => {
    const who = verify(secret, getCookie(c, COOKIE));
    if (!who) return c.redirect("/login");
    if (who === "a") c.set("user", { kind: "admin" });
    else {
      // Un commercial désactivé perd l'accès tout de suite, même avec une session en cours
      const seller = await app.repo.sellers.byId(Number(who.slice(1)));
      if (!seller?.active) {
        deleteCookie(c, COOKIE, { path: "/" });
        return c.redirect("/login");
      }
      c.set("user", { kind: "seller", seller });
    }
    c.header("Cache-Control", "no-store");
    await next();
  });

  // Pages réservées à l'admin ; un commercial est renvoyé vers ses prospects
  const adminOnly = async (c: Context<WebEnv>, next: Next) => {
    if (c.get("user").kind !== "admin") return c.redirect("/mes");
    await next();
  };
  for (const path of ["/", "/prospects", "/journal", "/equipe", "/equipe/*"]) web.use(path, adminOnly);
  web.use("/opportunites", async (c, next) => {
    const u = c.get("user");
    if (u.kind === "seller" && !may(sellerActorOf(u), "opportunites")) return c.redirect("/mes");
    await next();
  });

  registerSales(web, app, opts);

  // ── Vue d'ensemble ──────────────────────────────────────────────────────────
  web.get("/", async (c) => {
    const k = await app.repo.stats.funnel();
    const runs = await app.repo.runs.recent(8);
    const events = await app.repo.events.recent(25);
    const top = await app.repo.leads.top(8);
    const paused = await app.repo.settings.get("paused", false);
    const team = await teamSummary(app);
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
          ${team.length
            ? html`<section class="card">
                <h2>Équipe</h2>
                <ul class="funnel">
                  ${team.map((t) => html`<li><a href="/equipe/${t.id}">${t.name}</a><span class="muted">${t.open} en cours · ${t.rdv} RDV · <b>${t.won}</b> signé${t.won > 1 ? "s" : ""}</span></li>`)}
                </ul>
                <p><a href="/equipe">Gérer l'équipe</a></p>
              </section>`
            : ""}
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
    return c.html(layout({ title: "Vue d'ensemble", path: "/", paused, body, user: c.get("user") }));
  });

  // ── Prospects ───────────────────────────────────────────────────────────────
  web.get("/prospects", async (c) => {
    const status = c.req.query("statut") ?? "";
    const commune = c.req.query("commune") ?? "";
    const q = (c.req.query("q") ?? "").trim();
    const who = c.req.query("commercial") ?? "";
    const besoin = c.req.query("besoin") ?? "";
    const need = besoin in NEED_FILTERS ? (besoin as NeedFilter) : undefined;
    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const known = LEAD_STATUSES.find((s) => s === status && STATUS[s]) as LeadStatus | undefined;
    const seller = who === "libre" ? ("libre" as const) : /^\d+$/.test(who) ? Number(who) : undefined;
    const rows = await app.repo.leads.search({ status: known, commune: commune || undefined, q: q || undefined, seller, need, limit: PAGE + 1, offset: (page - 1) * PAGE });
    const communes = await app.repo.leads.communes();
    const sellers = await app.repo.sellers.all();
    const names = new Map(sellers.map((x) => [x.id, x.name]));
    const more = rows.length > PAGE;
    const qs = (p: number) => `?${new URLSearchParams({ statut: status, commune, q, commercial: who, besoin, page: String(p) })}`;
    const body = html`
      <h1>Prospects</h1>
      <p class="sub">Établissements trouvés dans l'annuaire officiel, puis étudiés par l'agent.</p>
      <form class="filters" method="get" role="search">
        <input type="search" name="q" value="${q}" placeholder="Nom de l'établissement" aria-label="Rechercher">
        <select name="statut" aria-label="Statut"><option value="">Tous les statuts</option>
          ${Object.entries(STATUS).map(([v, s]) => html`<option value="${v}" ${v === status ? "selected" : ""}>${s.label}</option>`)}
        </select>
        <select name="besoin" aria-label="Besoin"><option value="">Tous les besoins</option>
          ${Object.entries(NEED_FILTERS).map(([v, label]) => html`<option value="${v}" ${v === besoin ? "selected" : ""}>${label}</option>`)}
        </select>
        <select name="commune" aria-label="Commune"><option value="">Toutes les communes</option>
          ${communes.map((x) => html`<option value="${x.commune}" ${x.commune === commune ? "selected" : ""}>${x.commune} (${x.n})</option>`)}
        </select>
        ${sellers.length
          ? html`<select name="commercial" aria-label="Commercial"><option value="">Tous les commerciaux</option>
              <option value="libre" ${who === "libre" ? "selected" : ""}>Libres</option>
              ${sellers.map((x) => html`<option value="${x.id}" ${String(x.id) === who ? "selected" : ""}>${x.name}</option>`)}
            </select>`
          : ""}
        <button class="btn ghost">Filtrer</button>
      </form>
      <section class="card">
        ${rows.length
          ? html`<div class="table-wrap"><table>
              <thead><tr><th>Établissement</th><th class="hide-sm">Activité</th><th>Besoin</th><th class="num">Score</th><th>Statut</th><th class="hide-sm">Commercial</th><th class="hide-sm">Mis à jour</th></tr></thead>
              <tbody>${rows.slice(0, PAGE).map(
                (l) => html`<tr>
                  <td><a href="/prospects/${l.id}">${l.name}</a><br><span class="muted">${l.commune}</span></td>
                  <td class="hide-sm muted">${activity(l.naf)}</td>
                  <td><div class="badges">${needPills(l.needs)}</div></td>
                  <td class="num"><span class="score ${(l.score ?? 0) >= 75 ? "hi" : ""}">${l.score ?? "—"}</span></td>
                  <td>${statusPill(l.status)}</td>
                  <td class="hide-sm">${l.assigned_to ? html`${names.get(l.assigned_to) ?? "?"}<br>${stagePill(l.stage)}` : html`<span class="muted">—</span>`}</td>
                  <td class="hide-sm muted">${fmtDate(l.updated_at)}</td>
                </tr>`,
              )}</tbody></table></div>`
          : html`<p class="empty">Aucun prospect ne correspond.</p>`}
      </section>
      <nav class="pager" aria-label="Pages">
        ${page > 1 ? html`<a class="btn ghost" href="${qs(page - 1)}">Page précédente</a>` : ""}
        ${more ? html`<a class="btn ghost" href="${qs(page + 1)}">Page suivante</a>` : ""}
      </nav>`;
    return c.html(layout({ title: "Prospects", path: "/prospects", paused: await app.repo.settings.get("paused", false), body, user: c.get("user") }));
  });

  // ── Journal ─────────────────────────────────────────────────────────────────
  web.get("/journal", async (c) => {
    const kind = c.req.query("type") ?? "";
    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const rows = await app.repo.events.page({ kind: kind && EVENT_LABEL[kind] ? kind : undefined, limit: PAGE + 1, offset: (page - 1) * PAGE });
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
    return c.html(layout({ title: "Journal", path: "/journal", paused: await app.repo.settings.get("paused", false), body, user: c.get("user") }));
  });

  // ── Opportunités ────────────────────────────────────────────────────────────
  web.get("/opportunites", async (c) => {
    const all = c.req.query("tous") === "1";
    const rows = await app.repo.opportunities.latest(100, { withDismissed: all });
    const hidden = all ? 0 : await app.repo.opportunities.countDismissed();
    const label: Record<string, string> = { new: "Nouveau", notified: "Signalé", interested: "Intéressant", dismissed: "Écarté" };
    const body = html`
      <h1>Opportunités</h1>
      <p class="sub">Appels d'offres publics en Savoie et missions repérées dans les alertes des plateformes freelance.
        ${hidden ? html`${hidden} annonce${hidden > 1 ? "s" : ""} hors sujet masquée${hidden > 1 ? "s" : ""}, <a href="/opportunites?tous=1">tout afficher</a>.` : all ? html`<a href="/opportunites">Masquer les annonces hors sujet</a>.` : ""}</p>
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
    return c.html(layout({ title: "Opportunités", path: "/opportunites", paused: await app.repo.settings.get("paused", false), body, user: c.get("user") }));
  });

  return web;
}
