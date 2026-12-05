import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";
import { nafLabel } from "../naf.ts";
import type { SellerRow } from "../db/schema.ts";
import { STAGE } from "../sales/domain.ts";
import { NEED, normalizeNeeds, priority } from "../needs.ts";

export type WebUser = { kind: "admin" } | { kind: "seller"; seller: SellerRow };

type H = HtmlEscapedString | Promise<HtmlEscapedString>;

export const STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: "À étudier", tone: "muted" },
  qualified: { label: "Intéressant", tone: "blue" },
  draft_ready: { label: "Brouillon prêt", tone: "amber" },
  contacted: { label: "Contacté", tone: "blue" },
  replied: { label: "A répondu", tone: "green" },
  won: { label: "Client", tone: "green" },
  lost: { label: "Perdu", tone: "muted" },
  discarded: { label: "Écarté", tone: "muted" },
  do_not_contact: { label: "Ne pas contacter", tone: "red" },
};

export const DRAFT_STATUS: Record<string, string> = {
  pending: "En attente de validation",
  approved: "Validé, envoi en cours",
  sent: "Envoyé",
  rejected: "Ignoré",
  failed: "Échec",
};

export const EVENT_LABEL: Record<string, string> = {
  collect: "Collecte",
  "lead.new": "Nouveaux prospects",
  "lead.researched": "Étude",
  "lead.discarded": "Écarté",
  "lead.status": "Statut",
  "draft.created": "Brouillon",
  "draft.approved": "Validé",
  "draft.rejected": "Ignoré",
  "draft.edited": "Modifié",
  "mail.sent": "E-mail envoyé",
  "mail.failed": "Échec d'envoi",
  "mail.reply": "Réponse",
  optout: "Désinscription",
  "opportunity.new": "Opportunité",
  digest: "Résumé",
  chat: "Telegram",
  "lead.assigned": "Pris en charge",
  "lead.released": "Libéré",
  "lead.stage": "Étape",
  "lead.note": "Note",
  seller: "Équipe",
  error: "Erreur",
};

const JOB_LABEL: Record<string, string> = { collect: "Collecte", enrich: "Étude", digest: "Résumé du matin", inbox: "Boîte mail" };
export const jobLabel = (j: string) => JOB_LABEL[j] ?? j;

const TZ = "Europe/Paris";
export const fmtDate = (d: Date | string | null) =>
  d ? new Date(d).toLocaleString("fr-FR", { timeZone: TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtDay = (d: Date | string | null) =>
  d ? new Date(d).toLocaleDateString("fr-FR", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }) : "—";
export const fmtDuration = (a: Date, b: Date | null) => {
  if (!b) return "en cours";
  const s = Math.round((+b - +a) / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

export const statusPill = (s: string) => {
  const st = STATUS[s] ?? { label: s, tone: "muted" };
  return html`<span class="pill ${st.tone}">${st.label}</span>`;
};

export const stagePill = (s: string | null) => {
  if (!s || !(s in STAGE)) return html`<span class="pill muted">Libre</span>`;
  const st = STAGE[s as keyof typeof STAGE];
  return html`<span class="pill ${st.tone}">${st.emoji} ${st.label}</span>`;
};

export const activity = nafLabel;

// Badges de besoin (site, automatisation) et de priorité, pour les listes et la fiche
export const needPills = (needs: readonly string[]) =>
  normalizeNeeds(needs).map((n) => html`<span class="pill need-${n}">${NEED[n].emoji} ${NEED[n].label}</span> `);

export const priorityPill = (score: number | null) => {
  const p = priority(score);
  return p ? html`<span class="pill prio-${p.key}">${p.emoji} ${p.label}</span>` : "";
};

const ADMIN_NAV = [
  ["/", "Accueil"],
  ["/prospects", "Prospects"],
  ["/equipe", "Équipe"],
  ["/journal", "Journal"],
  ["/opportunites", "Opportunités"],
] as const;

function navFor(user: WebUser | undefined, siteUrl?: string): (readonly [string, string])[] {
  if (!user || user.kind === "admin") return [...ADMIN_NAV];
  const r = user.seller.rights;
  return [
    ["/mes", "Mes prospects"],
    ...(r.includes("prendre") ? [["/a-prendre", "À prendre"] as const] : []),
    ...(r.includes("opportunites") ? [["/opportunites", "Opportunités"] as const] : []),
    ...(r.includes("devis") && siteUrl ? [[`${siteUrl}/compte/devis`, "Devis ↗"] as const] : []),
  ];
}

export function layout(opts: { title: string; path: string; paused?: boolean; body: H; user?: WebUser; siteUrl?: string }) {
  const nav = navFor(opts.user, opts.siteUrl);
  const seller = opts.user?.kind === "seller" ? opts.user.seller : null;
  return html`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${opts.title} · Prospection Alpentic</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,300..700&family=Geist+Mono:wght@400;500&display=swap">
<style>${raw(CSS)}</style>
</head>
<body>
<header class="top">
  <a class="brand" href="/">alpentic <span>prospection</span></a>
  <nav aria-label="Sections">
    ${nav.map(([href, label]) => html`<a href="${href}" ${(href === "/" ? opts.path === "/" : opts.path.startsWith(href)) ? raw('aria-current="page"') : ""}>${label}</a>`)}
  </nav>
  <div class="state">
    ${seller ? html`<span class="muted">${seller.name}</span>` : opts.paused === undefined ? "" : opts.paused ? html`<span class="pill muted">En pause</span>` : html`<span class="pill live"><i></i>Actif</span>`}
    <form method="post" action="/logout"><button class="link">Sortir</button></form>
  </div>
</header>
<main>${opts.body}</main>
</body>
</html>`;
}

export function loginPage(error?: string) {
  return html`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Connexion · Prospection Alpentic</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,300..700&display=swap">
<style>${raw(CSS)}</style></head>
<body class="login">
<form method="post" action="/login" class="card login-card">
  <p class="brand">alpentic <span>prospection</span></p>
  <label for="password">Mot de passe</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
  ${error ? html`<p class="error" role="alert">${error}</p>` : ""}
  <button class="btn">Entrer</button>
  <p class="muted small">Commercial ? Écris <b>/connexion</b> au bot Telegram : il t'envoie un lien pour entrer.</p>
</form>
</body></html>`;
}

// Page intermédiaire du lien de connexion : le jeton n'est utilisé qu'à l'appui sur le bouton
export function magicPage(token: string) {
  return html`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>Connexion · Prospection Alpentic</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,300..700&display=swap">
<style>${raw(CSS)}</style></head>
<body class="login">
<form method="post" action="/connexion/${token}" class="card login-card">
  <p class="brand">alpentic <span>prospection</span></p>
  <p>Ton lien de connexion est prêt.</p>
  <button class="btn">Se connecter</button>
  <p class="muted small">Le lien ne sert qu'une fois. Tu resteras connecté 14 jours sur cet appareil.</p>
</form>
</body></html>`;
}

const CSS = `
:root{--ink:#0a1630;--ink-2:#101f3f;--ink-3:#17284d;--chalk:#f8fafb;--glacier:#8ea4bf;--line:rgb(142 164 191/.18);--amber:#ffb13b;--green:#6fd3a0;--red:#ff7b6b;--blue:#8fb8ff}
*{box-sizing:border-box}
html{background:var(--ink);color:var(--chalk);font:15px/1.5 Archivo,system-ui,sans-serif;font-variation-settings:"wdth" 100;-webkit-font-smoothing:antialiased}
body{margin:0;min-height:100vh}
a{color:inherit}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px;border-radius:3px}
.top{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:.75rem 2rem;padding:.9rem clamp(1rem,3vw,2rem);background:rgb(10 22 48/.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.brand{font-variation-settings:"wdth" 125;font-weight:600;font-size:1.15rem;letter-spacing:-.02em;text-decoration:none;margin:0}
.brand span{color:var(--glacier);font-weight:400}
.top nav{display:flex;gap:.25rem;overflow-x:auto;order:3;width:100%}
@media(min-width:860px){.top nav{order:0;width:auto}}
.top nav a{padding:.4rem .7rem;border-radius:999px;text-decoration:none;color:var(--glacier);white-space:nowrap}
.top nav a:hover{color:var(--chalk)}
.top nav a[aria-current]{background:var(--ink-3);color:var(--chalk)}
.state{margin-left:auto;display:flex;align-items:center;gap:1rem}
.state form{margin:0}
main{padding:clamp(1.25rem,3vw,2.5rem) clamp(1rem,3vw,2rem) 4rem;max-width:1280px;margin:0 auto}
h1{font-variation-settings:"wdth" 125;font-weight:300;font-size:clamp(1.9rem,4vw,2.8rem);letter-spacing:-.035em;line-height:1.05;margin:0 0 .4rem}
h2{font-variation-settings:"wdth" 115;font-weight:500;font-size:1.05rem;margin:0 0 .9rem}
.sub{color:var(--glacier);margin:0 0 2rem;max-width:60ch}
.grid{display:grid;gap:1rem}
.kpis{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:1rem}
.kpi{background:var(--ink-2);border:1px solid var(--line);border-radius:12px;padding:1rem 1.1rem}
.kpi b{display:block;font-variation-settings:"wdth" 125;font-weight:300;font-size:2.1rem;letter-spacing:-.04em;line-height:1}
.kpi span{color:var(--glacier);font-size:.85rem}
.kpi.hot{border-color:rgb(255 177 59/.5)}
.kpi.hot b{color:var(--amber)}
.cols{grid-template-columns:1fr}
@media(min-width:980px){.cols{grid-template-columns:3fr 2fr}}
.card{background:var(--ink-2);border:1px solid var(--line);border-radius:12px;padding:1.2rem}
.table-wrap{overflow-x:auto;margin:0 -1.2rem;padding:0 1.2rem}
table{width:100%;border-collapse:collapse;font-size:.92rem}
th{text-align:left;font-weight:500;color:var(--glacier);font-size:.8rem;padding:.5rem .6rem;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:.65rem .6rem;border-bottom:1px solid var(--line);vertical-align:top}
tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
td a{text-decoration:none}
td a:hover{text-decoration:underline}
.muted{color:var(--glacier)}
.pill{display:inline-flex;align-items:center;gap:.4rem;padding:.12rem .55rem;border-radius:999px;font-size:.78rem;white-space:nowrap;background:var(--ink-3);color:var(--glacier)}
.pill.amber{background:rgb(255 177 59/.16);color:var(--amber)}
.pill.green{background:rgb(111 211 160/.14);color:var(--green)}
.pill.red{background:rgb(255 123 107/.14);color:var(--red)}
.pill.blue{background:rgb(143 184 255/.14);color:var(--blue)}
.pill.need-site{background:rgb(143 184 255/.14);color:var(--blue)}
.pill.need-automation{background:rgb(255 177 59/.16);color:var(--amber)}
.pill.prio-hot{background:rgb(255 123 107/.14);color:var(--red)}
.pill.prio-warm{background:rgb(111 211 160/.14);color:var(--green)}
.pill.prio-cold{background:var(--ink-3);color:var(--glacier)}
.badges{display:flex;flex-wrap:wrap;gap:.3rem;margin-top:.25rem}
h1+.badges{margin:.4rem 0 .6rem}
.pill.live{background:rgb(111 211 160/.14);color:var(--green)}
.pill.live i{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 0 0 rgb(111 211 160/.6);animation:pulse 2s infinite}
@keyframes pulse{70%{box-shadow:0 0 0 7px rgb(111 211 160/0)}100%{box-shadow:0 0 0 0 rgb(111 211 160/0)}}
@media(prefers-reduced-motion:reduce){.pill.live i{animation:none}}
.score{font-variant-numeric:tabular-nums;font-weight:600}
.score.hi{color:var(--amber)}
.timeline{list-style:none;margin:0;padding:0}
.timeline li{display:grid;grid-template-columns:6.5rem 1fr;gap:.2rem .9rem;padding:.6rem 0;border-bottom:1px solid var(--line)}
.timeline li:last-child{border-bottom:0}
.timeline time{color:var(--glacier);font-size:.82rem;font-variant-numeric:tabular-nums;padding-top:.1rem}
.timeline .k{font-size:.75rem;color:var(--glacier);display:block}
.timeline .k.error{color:var(--red)}
.timeline .k.mail{color:var(--amber)}
.funnel{list-style:none;margin:0;padding:0}
.funnel li{display:flex;justify-content:space-between;gap:1rem;padding:.55rem 0;border-bottom:1px solid var(--line)}
.funnel li:last-child{border-bottom:0}
.funnel b{font-variant-numeric:tabular-nums}
.filters{display:flex;flex-wrap:wrap;gap:.6rem;margin-bottom:1.2rem}
input,select{font:inherit;color:var(--chalk);background:var(--ink-2);border:1px solid var(--line);border-radius:8px;padding:.55rem .75rem;min-height:2.6rem}
input[type=search]{flex:1;min-width:12rem}
.btn{font:inherit;font-weight:600;color:var(--ink);background:var(--amber);border:0;border-radius:999px;padding:.6rem 1.2rem;min-height:2.6rem;cursor:pointer}
.btn.ghost{background:transparent;color:var(--chalk);box-shadow:inset 0 0 0 1px var(--line)}
button.link{font:inherit;background:none;border:0;color:var(--glacier);cursor:pointer;padding:0}
button.link:hover{color:var(--chalk)}
dl.facts{display:grid;grid-template-columns:max-content 1fr;gap:.45rem 1.2rem;margin:0}
dl.facts dt{color:var(--glacier)}
dl.facts dd{margin:0;overflow-wrap:anywhere}
.mail{white-space:pre-wrap;background:var(--ink);border:1px solid var(--line);border-radius:10px;padding:1rem;margin:.6rem 0 0;font-size:.92rem}
.stack>*+*{margin-top:1rem}
.pager{display:flex;gap:.6rem;justify-content:flex-end;margin-top:1rem}
.empty{color:var(--glacier);padding:1rem 0}
.login{display:grid;place-items:center;padding:1.5rem}
.login-card{width:min(100%,22rem);display:flex;flex-direction:column;gap:.8rem}
.login-card .brand{margin-bottom:.8rem}
.error{color:var(--red);margin:0}
.obs{margin:0;padding-left:1.1rem}
.obs li+li{margin-top:.3rem}
.small{font-size:.85rem}
.actions{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
.actions form{margin:0}
.btn.sm{min-height:2.3rem;padding:.4rem .9rem;font-size:.9rem}
.btn.danger{background:transparent;color:var(--red);box-shadow:inset 0 0 0 1px rgb(255 123 107/.4)}
.btn[aria-pressed=true],.btn.ghost[aria-pressed=true]{background:var(--chalk);color:var(--ink);font-weight:600}
a.btn{display:inline-flex;align-items:center;text-decoration:none}
.stages{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.5rem}
.stages .btn{width:100%;font-weight:500}
.leads{list-style:none;margin:0;padding:0;display:grid;gap:.75rem}
.leads li{background:var(--ink-2);border:1px solid var(--line);border-radius:12px;padding:1rem 1.1rem;display:grid;gap:.35rem}
.leads .row{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.4rem 1rem}
.leads a.name{font-weight:600;text-decoration:none;font-size:1.05rem}
.leads a.name:hover{text-decoration:underline}
.contact{display:flex;flex-wrap:wrap;gap:.4rem 1rem}
.contact a{color:var(--amber);text-decoration:none;overflow-wrap:anywhere}
.notice{background:rgb(255 177 59/.1);border:1px solid rgb(255 177 59/.35);border-radius:12px;padding:1rem 1.1rem;margin-bottom:1rem}
.copy{font-family:"Geist Mono",ui-monospace,monospace;font-size:.85rem;background:var(--ink);border:1px solid var(--line);border-radius:8px;padding:.7rem .8rem;overflow-wrap:anywhere;user-select:all}
.checks{display:grid;gap:.6rem;margin:0 0 1rem;padding:0;border:0}
.checks label{display:grid;grid-template-columns:auto 1fr;gap:.1rem .6rem;align-items:start;cursor:pointer}
.checks input{min-height:auto;margin-top:.3rem;accent-color:var(--amber)}
.checks small{grid-column:2;color:var(--glacier)}
textarea{font:inherit;color:var(--chalk);background:var(--ink);border:1px solid var(--line);border-radius:8px;padding:.6rem .75rem;width:100%;min-height:5rem;resize:vertical}
.field{display:flex;flex-wrap:wrap;gap:.6rem}
.field input{flex:1;min-width:12rem}
.tabs{display:flex;flex-wrap:wrap;gap:.4rem;margin:0 0 1rem}
.tabs a{padding:.35rem .75rem;border-radius:999px;text-decoration:none;color:var(--glacier);box-shadow:inset 0 0 0 1px var(--line);font-size:.9rem}
.tabs a[aria-current]{background:var(--ink-3);color:var(--chalk)}
@media(max-width:640px){.top nav{margin:0 -.4rem}.top nav a{padding:.4rem .55rem;font-size:.92rem}.hide-sm{display:none}.timeline li{grid-template-columns:1fr}}
`;
