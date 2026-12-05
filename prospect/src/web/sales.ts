// Pages du suivi commercial : l'espace d'un commercial (ses prospects, les prospects libres),
// la fiche prospect commune à l'admin et aux commerciaux, et la page Équipe de l'admin.
// Toutes les actions passent par src/sales/service.ts, comme celles du bot.
import type { Context, Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { html } from "hono/html";
import type { App } from "../app.ts";
import type { LeadRow, SellerRow } from "../db/schema.ts";
import { CLOSED, RIGHT_INFO, SALES_STAGES, STAGE, canView, canWork, isStage, may, type SalesStage } from "../sales/domain.ts";
import {
  addNote, assignLead, changeStage, inviteSeller, releaseLead, renewInvite, setSellerActive, setSellerEmail, setSellerRights, stopLead, takeLead,
} from "../sales/service.ts";
import { INVITE_DAYS } from "../sales/tokens.ts";
import { DRAFT_STATUS, activity, fmtDate, fmtDay, layout, stagePill, statusPill, type WebUser, needPills, priorityPill } from "./views.ts";
import { actorOfUser } from "./guards.ts";
import { timeline, type WebEnv } from "./server.ts";

const FLASH = "alp_flash";

type C = Context<WebEnv>;

// Message d'une action, affiché une fois sur la page suivante
const flash = (c: C, text: string, tone: "ok" | "error" = "ok") =>
  setCookie(c, FLASH, encodeURIComponent(`${tone}:${text.slice(0, 300)}`), { httpOnly: true, sameSite: "Lax", path: "/", maxAge: 60 });
function takeFlash(c: C) {
  const raw = getCookie(c, FLASH);
  if (!raw) return "";
  deleteCookie(c, FLASH, { path: "/" });
  const [tone, ...rest] = decodeURIComponent(raw).split(":");
  return html`<p class="notice ${tone === "error" ? "error" : ""}" role="status">${rest.join(":")}</p>`;
}

const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);
const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const back = (c: C, fallback: string) => {
  const ref = c.req.header("referer");
  try {
    const u = ref ? new URL(ref) : null;
    return u && u.host === (c.req.header("x-forwarded-host") ?? c.req.header("host")) ? `${u.pathname}${u.search}` : fallback;
  } catch {
    return fallback;
  }
};

export async function teamSummary(app: App) {
  const [sellers, counts] = await Promise.all([app.repo.sellers.all(), app.repo.sales.countsBySeller()]);
  return sellers
    .filter((s) => s.active)
    .map((s) => {
      const mine = counts.filter((x) => x.seller_id === s.id);
      const n = (f: (st: SalesStage | null) => boolean) => mine.filter((x) => f(x.stage)).reduce((a, x) => a + x.n, 0);
      return { id: s.id, name: s.name, open: n((st) => !st || !CLOSED.has(st)), rdv: n((st) => st === "rdv"), devis: n((st) => st === "devis"), won: n((st) => st === "gagne"), lost: n((st) => st === "perdu") };
    });
}

export function registerSales(web: Hono<WebEnv>, app: App, opts: { botUsername?: () => string | undefined }) {
  const siteUrl = app.config.SITE_URL.replace(/\/$/, "");
  const page = async (c: C, title: string, path: string, body: unknown) =>
    c.html(layout({ title, path, body: body as never, user: c.get("user"), siteUrl, paused: c.get("user").kind === "admin" ? await app.repo.settings.get("paused", false) : undefined }));
  const sellerOf = (u: WebUser) => (u.kind === "seller" ? u.seller : null);
  const leadId = (c: C) => Number(c.req.param("id"));

  // Lien vers la page Devis du site, prérempli pour ce prospect
  const quoteLink = (l: LeadRow) =>
    `${siteUrl}/compte/devis?${new URLSearchParams({ ...(l.email ? { email: l.email } : {}), projet: l.name, prospect: String(l.id) })}`;

  // ── Espace du commercial ────────────────────────────────────────────────────
  web.get("/mes", async (c) => {
    const s = sellerOf(c.get("user"));
    if (!s) return c.redirect("/prospects?commercial=libre");
    const filter = c.req.query("etape") ?? "";
    const stage = isStage(filter) ? filter : undefined;
    const leads = await app.repo.sales.portfolio(s.id, { stage, withClosed: filter === "tout" });
    const counts = await app.repo.sales.countsByStage(s.id);
    const n = (st: SalesStage) => counts.find((x) => x.stage === st)?.n ?? 0;
    const open = counts.filter((x) => !x.stage || !CLOSED.has(x.stage)).reduce((a, x) => a + x.n, 0);
    const body = html`
      ${takeFlash(c)}
      <h1>Mes prospects</h1>
      <p class="sub">${open} en cours, ${n("rdv")} RDV, ${n("devis")} devis envoyé${n("devis") > 1 ? "s" : ""}, ${n("gagne")} signé${n("gagne") > 1 ? "s" : ""}.
        ${s.rights.includes("prendre") ? html`<a href="/a-prendre">Prendre de nouveaux prospects</a>.` : ""}</p>
      <nav class="tabs" aria-label="Étapes">
        <a href="/mes" ${!filter ? 'aria-current="page"' : ""}>En cours</a>
        ${SALES_STAGES.filter((st) => n(st)).map((st) => html`<a href="/mes?etape=${st}" ${filter === st ? 'aria-current="page"' : ""}>${STAGE[st].emoji} ${STAGE[st].label} (${n(st)})</a>`)}
        <a href="/mes?etape=tout" ${filter === "tout" ? 'aria-current="page"' : ""}>Tout</a>
      </nav>
      ${leads.length ? html`<ul class="leads">${leads.map((l) => leadItem(l))}</ul>` : html`<section class="card"><p class="empty">Rien ici pour l'instant.</p></section>`}`;
    return page(c, "Mes prospects", "/mes", body);
  });

  web.get("/a-prendre", async (c) => {
    const u = c.get("user");
    const s = sellerOf(u);
    if (u.kind === "admin") return c.redirect("/prospects?commercial=libre");
    if (!s?.rights.includes("prendre")) return c.redirect("/mes");
    const leads = await app.repo.sales.available(40);
    const body = html`
      ${takeFlash(c)}
      <h1>À prendre</h1>
      <p class="sub">Prospects étudiés et jugés intéressants, que personne ne suit encore. Les mieux notés d'abord.</p>
      ${leads.length
        ? html`<ul class="leads">${leads.map(
            (l) => html`<li>
              <div class="row"><a class="name" href="/prospects/${l.id}">${l.name}</a><span class="score ${(l.score ?? 0) >= 75 ? "hi" : ""}">${l.score ?? "—"} / 100</span></div>
              <span class="muted">${activity(l.naf)}, ${l.commune ?? ""}${l.phone || l.email ? "" : " · pas de contact trouvé"}</span>
              <div class="badges">${priorityPill(l.score)} ${needPills(l.needs)}</div>
              ${l.offer ? html`<span>${l.offer}</span>` : ""}
              <form method="post" action="/prospects/${l.id}/prendre" class="actions"><button class="btn sm">🙋 Je prends</button></form>
            </li>`,
          )}</ul>`
        : html`<section class="card"><p class="empty">Aucun prospect libre pour l'instant. Les nouveaux arrivent chaque matin.</p></section>`}`;
    return page(c, "À prendre", "/a-prendre", body);
  });

  function leadItem(l: LeadRow) {
    return html`<li>
      <div class="row"><a class="name" href="/prospects/${l.id}">${l.name}</a>${stagePill(l.stage)}</div>
      <span class="muted">${activity(l.naf)}, ${l.commune ?? ""}${l.stage_at ? ` · depuis le ${fmtDay(l.stage_at)}` : ""}</span>
      <div class="badges">${needPills(l.needs)}</div>
      <div class="contact">
        ${l.phone ? html`<a href="${telHref(l.phone)}">📞 ${l.phone}</a>` : ""}
        ${l.email ? html`<a href="mailto:${l.email}">✉️ ${l.email}</a>` : ""}
      </div>
    </li>`;
  }

  // ── Fiche prospect (admin et commerciaux) ───────────────────────────────────
  web.get("/prospects/:id{[0-9]+}", async (c) => {
    const user = c.get("user");
    const actor = actorOfUser(user);
    const l = await app.repo.leads.byId(leadId(c));
    if (!l || !canView(actor, l)) {
      return c.html(layout({ title: "Introuvable", path: "/prospects", user, siteUrl, body: html`<h1>Prospect introuvable</h1><p><a href="${user.kind === "admin" ? "/prospects" : "/mes"}">Retour à la liste</a></p>` }), 404);
    }
    const [drafts, events, notes, sellers] = await Promise.all([
      app.repo.drafts.forLead(l.id),
      app.repo.events.forLead(l.id, 50),
      app.repo.events.notes(l.id, 20),
      user.kind === "admin" ? app.repo.sellers.all() : Promise.resolve([] as SellerRow[]),
    ]);
    const assignee = l.assigned_to ? ((await app.repo.sellers.byId(l.assigned_to))?.name ?? "?") : null;
    const working = canWork(actor, l) && l.assigned_to !== null;
    const obs = l.audit.observations ?? [];
    const website = safeUrl(l.website);
    const backTo = user.kind === "admin" ? "/prospects" : l.assigned_to ? "/mes" : "/a-prendre";

    const body = html`
      ${takeFlash(c)}
      <p><a href="${backTo}" class="muted">← ${user.kind === "admin" ? "Prospects" : l.assigned_to ? "Mes prospects" : "À prendre"}</a></p>
      <h1>${l.name}</h1>
      <div class="badges">${priorityPill(l.score)} ${needPills(l.needs)}</div>
      <p class="sub">${activity(l.naf)} à ${l.commune} · ${statusPill(l.status)} ${l.assigned_to ? html`· ${stagePill(l.stage)} · suivi par <b>${assignee}</b>` : ""}</p>
      <div class="grid cols">
        <div class="stack">
          ${working
            ? html`<section class="card">
                <h2>Où en es-tu ?</h2>
                <form method="post" action="/prospects/${l.id}/etape" class="stages">
                  ${SALES_STAGES.map((st) => html`<button class="btn ghost sm" name="etape" value="${st}" aria-pressed="${st === l.stage ? "true" : "false"}">${STAGE[st].emoji} ${STAGE[st].label}</button>`)}
                </form>
                <form method="post" action="/prospects/${l.id}/note" class="stack" style="margin-top:1rem">
                  <label for="note" class="muted small">Note après un appel, un rendez-vous…</label>
                  <textarea id="note" name="note" maxlength="1000" required placeholder="ex. rappeler jeudi matin, la gérante décide"></textarea>
                  <div class="actions"><button class="btn sm">Ajouter la note</button></div>
                </form>
                <div class="actions" style="margin-top:1rem">
                  ${may(actor, "devis") ? html`<a class="btn sm" href="${quoteLink(l)}">📄 Faire un devis</a>` : ""}
                  <form method="post" action="/prospects/${l.id}/lacher"><button class="btn ghost sm">↩️ Lâcher</button></form>
                  <details>
                    <summary class="btn danger sm" style="list-style:none">⛔ Ne plus contacter</summary>
                    <form method="post" action="/prospects/${l.id}/stop" class="stack" style="margin-top:.6rem">
                      <p class="small muted">Il a demandé à ne plus être contacté : il passe en perdu, son adresse est mise sur liste noire et ses e-mails en attente sont écartés. Définitif.</p>
                      <button class="btn danger sm">Confirmer</button>
                    </form>
                  </details>
                </div>
              </section>`
            : ""}
          ${!l.assigned_to && user.kind === "seller" && may(actor, "prendre")
            ? html`<section class="card"><h2>Libre</h2><p class="muted">Personne ne suit ce prospect.</p>
                <form method="post" action="/prospects/${l.id}/prendre"><button class="btn">🙋 Je prends</button></form></section>`
            : ""}
          <section class="card">
            <h2>Ce que l'agent a vu</h2>
            ${l.angle ? html`<p>${l.angle}</p>` : ""}
            ${obs.length ? html`<ul class="obs">${obs.map((o) => html`<li>${o}</li>`)}</ul>` : html`<p class="empty">${l.researched_at ? "Aucun constat particulier." : "Pas encore étudié."}</p>`}
            ${l.audit.discard_reason ? html`<p class="muted">Écarté : ${l.audit.discard_reason}</p>` : ""}
            ${l.research_error ? html`<p class="error">Dernière erreur : ${l.research_error}</p>` : ""}
          </section>
          ${notes.length
            ? html`<section class="card"><h2>Notes</h2><ol class="timeline">${notes.map(
                (n) => html`<li><time>${fmtDate(n.at)}</time><div><span class="k">${n.seller_name ?? "Jérémy"}</span>${n.message}</div></li>`,
              )}</ol></section>`
            : ""}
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
            ${drafts.some((d) => d.status === "pending") ? html`<p class="muted small">Les e-mails se valident dans Telegram (/brouillons).</p>` : ""}
          </section>
        </div>
        <div class="stack">
          ${user.kind === "admin"
            ? html`<section class="card">
                <h2>Commercial</h2>
                <form method="post" action="/prospects/${l.id}/attribuer" class="field">
                  <select name="commercial" aria-label="Commercial">
                    <option value="">Personne (libre)</option>
                    ${sellers.filter((s) => s.active || s.id === l.assigned_to).map((s) => html`<option value="${s.id}" ${s.id === l.assigned_to ? "selected" : ""}>${s.name}</option>`)}
                  </select>
                  <button class="btn ghost">Attribuer</button>
                </form>
                ${sellers.length ? "" : html`<p class="muted small">Ajoute un commercial dans <a href="/equipe">Équipe</a>.</p>`}
              </section>`
            : ""}
          <section class="card">
            <h2>Contact</h2>
            <dl class="facts">
              <dt>Téléphone</dt><dd>${l.phone ? html`<a href="${telHref(l.phone)}">${l.phone}</a>` : "—"}</dd>
              <dt>E-mail</dt><dd>${l.email ? html`<a href="mailto:${l.email}">${l.email}</a>` : "—"}</dd>
              <dt>Site</dt><dd>${website ? html`<a href="${website}" target="_blank" rel="noopener noreferrer">${website}</a>` : "aucun trouvé"}</dd>
              <dt>Adresse</dt><dd>${l.address ?? "—"}</dd>
            </dl>
          </section>
          <section class="card">
            <h2>Fiche</h2>
            <dl class="facts">
              <dt>Score</dt><dd><span class="score ${(l.score ?? 0) >= 75 ? "hi" : ""}">${l.score ?? "—"}</span>${l.score !== null ? " / 100" : ""}</dd>
              <dt>Offre</dt><dd>${l.offer ?? "—"}</dd>
              <dt>Vitesse</dt><dd>${l.pagespeed !== null ? `${l.pagespeed} / 100 sur mobile` : "—"}</dd>
              <dt>Tri</dt><dd>${l.triage !== null ? html`${l.triage} / 100${l.triage_reason ? html` <span class="muted">(${l.triage_reason})</span>` : ""}` : "—"}</dd>
              <dt>Société</dt><dd>${l.legal_name ?? "—"}${l.siret ? html`<br><span class="muted">SIRET ${l.siret}</span>` : ""}</dd>
              <dt>Ouvert le</dt><dd>${fmtDay(l.opened_on)}</dd>
              <dt>Étudié le</dt><dd>${fmtDate(l.researched_at)}</dd>
            </dl>
          </section>
          <section class="card"><h2>Historique</h2>${timeline(events, false)}</section>
        </div>
      </div>`;
    return page(c, l.name, user.kind === "admin" ? "/prospects" : "/mes", body);
  });

  // ── Actions sur un prospect ─────────────────────────────────────────────────
  const done = (c: C, r: { ok: boolean; error?: string }, ok: string, to: string) => {
    flash(c, r.ok ? ok : (r.error ?? "Impossible."), r.ok ? "ok" : "error");
    return c.redirect(to);
  };

  web.post("/prospects/:id{[0-9]+}/prendre", async (c) => {
    const s = sellerOf(c.get("user"));
    if (!s) return c.redirect(`/prospects/${leadId(c)}`);
    const r = await takeLead(app, s, leadId(c));
    return done(c, r, "C'est à toi : il est dans ton portefeuille.", r.ok ? `/prospects/${leadId(c)}` : back(c, "/a-prendre"));
  });

  web.post("/prospects/:id{[0-9]+}/etape", async (c) => {
    const form = await c.req.parseBody();
    if (!isStage(form.etape)) return c.redirect(`/prospects/${leadId(c)}`);
    const r = await changeStage(app, actorOfUser(c.get("user")), leadId(c), form.etape);
    return done(c, r, `Étape : ${STAGE[form.etape].label}.`, `/prospects/${leadId(c)}`);
  });

  web.post("/prospects/:id{[0-9]+}/note", async (c) => {
    const form = await c.req.parseBody();
    const r = await addNote(app, actorOfUser(c.get("user")), leadId(c), typeof form.note === "string" ? form.note : "");
    return done(c, r, "Note ajoutée.", `/prospects/${leadId(c)}`);
  });

  web.post("/prospects/:id{[0-9]+}/lacher", async (c) => {
    const user = c.get("user");
    const r = await releaseLead(app, actorOfUser(user), leadId(c));
    return done(c, r, "Prospect lâché : il redevient libre.", user.kind === "admin" ? `/prospects/${leadId(c)}` : "/mes");
  });

  web.post("/prospects/:id{[0-9]+}/stop", async (c) => {
    const r = await stopLead(app, actorOfUser(c.get("user")), leadId(c));
    return done(c, r, "Noté : plus aucun contact avec ce prospect.", `/prospects/${leadId(c)}`);
  });

  web.post("/prospects/:id{[0-9]+}/attribuer", async (c) => {
    if (c.get("user").kind !== "admin") return c.redirect("/mes");
    const form = await c.req.parseBody();
    const target = typeof form.commercial === "string" && /^\d+$/.test(form.commercial) ? Number(form.commercial) : null;
    const r = await assignLead(app, leadId(c), target);
    return done(c, r, target ? "Prospect attribué." : "Le prospect est de nouveau libre.", `/prospects/${leadId(c)}`);
  });

  // ── Équipe (admin) ──────────────────────────────────────────────────────────
  const inviteUrl = (token: string) => {
    const bot = opts.botUsername?.();
    return bot ? `https://t.me/${bot}?start=${token}` : null;
  };
  const inviteNotice = (s: SellerRow, token: string) => {
    const url = inviteUrl(token);
    return html`<section class="notice">
      <h2>Lien d'invitation pour ${s.name}</h2>
      <p>Envoie-lui ce lien (par SMS ou en privé). En l'ouvrant, il appuie sur <b>Démarrer</b> dans Telegram et son compte est lié. Valable ${INVITE_DAYS} jours, une seule fois.
        <b>Il ne sera plus affiché</b> : en cas de perte, crée un nouveau lien.</p>
      ${url ? html`<p class="copy">${url}</p>` : html`<p>Le bot n'est pas joignable pour l'instant. Qu'il ouvre le bot et écrive :</p><p class="copy">/start ${token}</p>`}
    </section>`;
  };

  async function teamPage(c: C, notice?: unknown) {
    const [sellers, summary] = await Promise.all([app.repo.sellers.all(), teamSummary(app)]);
    const byId = new Map(summary.map((t) => [t.id, t]));
    const body = html`
      ${notice ?? takeFlash(c)}
      <h1>Équipe</h1>
      <p class="sub">Les commerciaux prennent des prospects dans Telegram (bouton « Je prends ») ou ici, et les font avancer. Tu vois tout en direct.</p>
      <section class="card">
        ${sellers.length
          ? html`<div class="table-wrap"><table>
              <thead><tr><th>Commercial</th><th class="hide-sm">Telegram</th><th class="num">En cours</th><th class="num hide-sm">RDV</th><th class="num hide-sm">Devis</th><th class="num">Signés</th><th class="hide-sm">Vu</th></tr></thead>
              <tbody>${sellers.map((s) => {
                const t = byId.get(s.id);
                return html`<tr>
                  <td><a href="/equipe/${s.id}">${s.name}</a>${s.active ? "" : html` <span class="pill muted">désactivé</span>`}</td>
                  <td class="hide-sm">${telegramState(s)}</td>
                  <td class="num">${t?.open ?? 0}</td><td class="num hide-sm">${t?.rdv ?? 0}</td><td class="num hide-sm">${t?.devis ?? 0}</td>
                  <td class="num"><b>${t?.won ?? 0}</b></td>
                  <td class="hide-sm muted">${fmtDate(s.last_seen_at)}</td>
                </tr>`;
              })}</tbody></table></div>`
          : html`<p class="empty">Aucun commercial pour l'instant.</p>`}
      </section>
      <section class="card" style="margin-top:1rem">
        <h2>Ajouter un commercial</h2>
        <form method="post" action="/equipe" class="field">
          <input name="name" required minlength="2" maxlength="60" placeholder="Prénom (ex. Simon)" aria-label="Prénom">
          <button class="btn">Créer et obtenir son lien</button>
        </form>
        <p class="muted small">Il pourra suivre ses prospects tout de suite. Tu règles ses droits (envoi d'e-mails, devis…) sur sa fiche.</p>
      </section>`;
    return page(c, "Équipe", "/equipe", body);
  }

  const telegramState = (s: SellerRow) =>
    s.telegram_id
      ? html`<span class="pill green">lié${s.telegram_username ? ` · @${s.telegram_username}` : ""}</span>`
      : s.invite_expires_at && s.invite_expires_at > new Date()
        ? html`<span class="pill amber">invitation envoyée</span>`
        : html`<span class="pill red">pas lié</span>`;

  web.get("/equipe", (c) => teamPage(c));

  web.post("/equipe", async (c) => {
    const form = await c.req.parseBody();
    const r = await inviteSeller(app, typeof form.name === "string" ? form.name : "");
    if ("error" in r) {
      flash(c, r.error, "error");
      return c.redirect("/equipe");
    }
    // Le lien n'est montré qu'ici, dans la réponse : seule son empreinte est gardée
    return teamPage(c, inviteNotice(r.seller, r.token));
  });

  web.get("/equipe/:id{[0-9]+}", async (c) => sellerPage(c));

  async function sellerPage(c: C, notice?: unknown) {
    const s = await app.repo.sellers.byId(leadId(c));
    if (!s) return c.html(layout({ title: "Introuvable", path: "/equipe", user: c.get("user"), body: html`<h1>Commercial introuvable</h1><p><a href="/equipe">Retour</a></p>` }), 404);
    const [leads, events] = await Promise.all([app.repo.sales.portfolio(s.id, { withClosed: true }), app.repo.events.forSeller(s.id, 40)]);
    const body = html`
      ${notice ?? takeFlash(c)}
      <p><a href="/equipe" class="muted">← Équipe</a></p>
      <h1>${s.name}</h1>
      <p class="sub">${telegramState(s)} ${s.active ? "" : html`<span class="pill muted">désactivé</span>`} · ajouté le ${fmtDay(s.created_at)}${s.last_seen_at ? `, vu le ${fmtDate(s.last_seen_at)}` : ""}</p>
      <div class="grid cols">
        <div class="stack">
          <section class="card">
            <h2>Ses prospects (${leads.length})</h2>
            ${leads.length
              ? html`<div class="table-wrap"><table>
                  <thead><tr><th>Établissement</th><th>Étape</th><th class="hide-sm">Depuis</th></tr></thead>
                  <tbody>${leads.map((l) => html`<tr><td><a href="/prospects/${l.id}">${l.name}</a><br><span class="muted">${l.commune ?? ""}</span></td><td>${stagePill(l.stage)}</td><td class="hide-sm muted">${fmtDate(l.stage_at)}</td></tr>`)}</tbody>
                </table></div>`
              : html`<p class="empty">Aucun prospect pour l'instant.</p>`}
          </section>
          <section class="card"><h2>Ce qu'il a fait</h2>${timeline(events)}</section>
        </div>
        <div class="stack">
          <section class="card">
            <h2>Droits</h2>
            <form method="post" action="/equipe/${s.id}/droits">
              <fieldset class="checks">
                <legend class="muted small" style="margin-bottom:.6rem">Toujours permis : voir ses prospects, changer leur étape, noter, les lâcher.</legend>
                ${Object.entries(RIGHT_INFO).map(
                  ([r, info]) => html`<label><input type="checkbox" name="droits" value="${r}" ${s.rights.includes(r as never) ? "checked" : ""}><span>${info.label}</span><small>${info.detail}</small></label>`,
                )}
              </fieldset>
              <button class="btn ghost">Enregistrer les droits</button>
            </form>
          </section>
          <section class="card">
            <h2>Compte sur le site</h2>
            <p class="muted small">L'adresse de son compte client sur le site. Avec le droit « Faire des devis », ce compte ouvre la page des devis.</p>
            <form method="post" action="/equipe/${s.id}/email" class="field">
              <input type="email" name="email" value="${s.email ?? ""}" placeholder="simon@exemple.fr" aria-label="Adresse e-mail">
              <button class="btn ghost">Enregistrer</button>
            </form>
          </section>
          <section class="card stack">
            <h2>Accès</h2>
            <form method="post" action="/equipe/${s.id}/invitation">
              <button class="btn ghost sm">Nouveau lien Telegram</button>
              <p class="muted small">Délie son compte Telegram actuel (téléphone perdu, mauvais compte) et crée un nouveau lien.</p>
            </form>
            <form method="post" action="/equipe/${s.id}/actif">
              <input type="hidden" name="actif" value="${s.active ? "0" : "1"}">
              <button class="btn ${s.active ? "danger" : ""} sm">${s.active ? "Désactiver" : "Réactiver"}</button>
              ${s.active ? html`<p class="muted small">Il perd l'accès tout de suite (bot et site), et ses prospects en cours redeviennent libres.</p>` : ""}
            </form>
          </section>
        </div>
      </div>`;
    return page(c, s.name, "/equipe", body);
  }

  web.post("/equipe/:id{[0-9]+}/droits", async (c) => {
    const form = await c.req.parseBody({ all: true });
    const raw = form.droits;
    await setSellerRights(app, leadId(c), (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((x): x is string => typeof x === "string"));
    flash(c, "Droits enregistrés.");
    return c.redirect(`/equipe/${leadId(c)}`);
  });

  web.post("/equipe/:id{[0-9]+}/email", async (c) => {
    const form = await c.req.parseBody();
    const r = await setSellerEmail(app, leadId(c), typeof form.email === "string" ? form.email : "");
    flash(c, r.ok ? "Adresse enregistrée." : r.error, r.ok ? "ok" : "error");
    return c.redirect(`/equipe/${leadId(c)}`);
  });

  web.post("/equipe/:id{[0-9]+}/actif", async (c) => {
    const form = await c.req.parseBody();
    const active = form.actif === "1";
    const released = await setSellerActive(app, leadId(c), active);
    flash(c, active ? "Compte réactivé." : `Compte désactivé${released ? `, ${released} prospect${released > 1 ? "s" : ""} libéré${released > 1 ? "s" : ""}` : ""}.`);
    return c.redirect(`/equipe/${leadId(c)}`);
  });

  web.post("/equipe/:id{[0-9]+}/invitation", async (c) => {
    const token = await renewInvite(app, leadId(c));
    const s = await app.repo.sellers.byId(leadId(c));
    if (!token || !s) return c.redirect("/equipe");
    return sellerPage(c, inviteNotice(s, token));
  });
}
